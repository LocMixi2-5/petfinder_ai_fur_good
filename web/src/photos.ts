import type { InferenceSession } from 'onnxruntime-web'
import { artifactUrl, gate, twins, vision, clamp } from './core/contract'
import { postprocess, preprocess, type Analysis } from './core/vision'
import { dHash } from './core/shield'
import type { Pet } from './core/twins'


export interface Photo extends Analysis {
  image: HTMLImageElement
  engine: string
  hash: string
  ms: number
  runMs: number
  gate: GateResult
  species: Pet['species']
}

function readPixels(image: HTMLImageElement, w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  // This scratch canvas is read back immediately. Keep preprocessing on
  // the CPU to avoid GPU readback stalls and inconsistent resampling.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(image, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h).data
}

function fingerprint(image: HTMLImageElement) {
  const data = readPixels(image, 9, 8)
  return dHash(Array.from({ length: 72 }, (_, i) =>
    Math.round(.299 * data[i * 4] + .587 * data[i * 4 + 1] + .114 * data[i * 4 + 2])))
}

async function getModel(spec: typeof gate | typeof vision) {
  const r = await fetch(artifactUrl(spec.artifact_path))
  if (!r.ok || r.headers.get('content-type')?.includes('text/html')) throw new Error('Model unavailable')
  const file = new Uint8Array(await r.arrayBuffer())
  if (!file.length || file.length > spec.max_size_mb * 1024 * 1024) throw new Error('Invalid model size')
  return file
}

// The fallback flag moved from GPUAdapter to GPUAdapterInfo. Some software
// adapters expose only a renderer name, even when the flag says false.
type Adapter = {
  isFallbackAdapter?: boolean
  info?: { isFallbackAdapter?: boolean; vendor?: string; architecture?: string; device?: string; description?: string }
}
type GPU = { requestAdapter(): Promise<Adapter | null> }

function isSoftware({ info, isFallbackAdapter }: Adapter) {
  const renderer = [info?.vendor, info?.architecture, info?.device, info?.description].join(' ')
  return info?.isFallbackAdapter || isFallbackAdapter ||
    /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render|\bwarp\b|\bcpu\b/i.test(renderer)
}

export async function hardwareAdapter(gpu?: GPU, timeoutMs = 250) {
  if (!gpu) return null
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const adapter = await Promise.race([
      gpu.requestAdapter(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs) }),
    ])
    if (!adapter || isSoftware(adapter)) return null
    return (adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter) === false ? adapter : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export interface GateResult {
  probabilities: number[]
  runMs: number
  engine: string
}
export class NonPetError extends Error {
  constructor(readonly gate: GateResult) { super('No dog or cat detected. Please upload a pet photo.') }
}

interface Runtime {
  ort: typeof import('onnxruntime-web')
  provider: 'webgpu' | 'wasm'
  sessions: Map<string, InferenceSession>
}

async function loadRuntime(): Promise<Runtime> {
  const adapter = await hardwareAdapter((navigator as Navigator & { gpu?: GPU }).gpu)
  if (adapter) {
    try {
      const ort = await import('onnxruntime-web/webgpu')
      ort.env.webgpu.adapter = adapter
      return { ort, provider: 'webgpu', sessions: new Map() }
    } catch { /* Retry on the CPU with the same weights. */ }
  }
  return { ort: await import('onnxruntime-web/wasm'), provider: 'wasm', sessions: new Map() }
}

let runtime: Runtime | undefined
let queue = Promise.resolve()

async function infer(rgba: Uint8ClampedArray) {
  const backend = runtime ??= await loadRuntime()
  const { ort, sessions } = backend
  ort.env.wasm.numThreads = 1
  const tensor = new ort.Tensor('float32', preprocess(rgba), gate.input.shape)
  async function run(spec: typeof gate | typeof vision) {
    const path = spec.artifact_path
    const provider = backend.provider
    let session = sessions.get(path)
    if (!session) {
      session = await ort.InferenceSession.create(await getModel(spec), { executionProviders: [provider] })
      sessions.set(path, session)
      if (provider === 'webgpu') {
        const device = await ort.env.webgpu.device as { adapterInfo?: Adapter['info'] } | undefined
        if (device?.adapterInfo && isSoftware({ info: device.adapterInfo })) throw new Error('Software WebGPU device')
      }
    }
    const start = performance.now()
    const result = await session.run({ [spec.input.name]: tensor })
    const runMs = performance.now() - start
    const arrays: Record<string, Float32Array> = {}
    for (const [name, output] of Object.entries(spec.outputs)) {
      const t = result[name]
      if (t?.type !== output.dtype || t.dims.join() !== output.shape.join()) throw new Error('Model shape mismatch')
      arrays[name] = t.data as Float32Array
    }
    return { arrays, runMs, engine: provider === 'webgpu' ? 'WebGPU' : 'WASM' }
  }
  async function execute(spec: typeof gate | typeof vision) {
    try { return await run(spec) } catch (e) {
      if (backend.provider === 'wasm') throw e
      await Promise.all([...sessions.values()].map(s => s.release().catch(() => {})))
      sessions.clear()
      backend.provider = 'wasm'
      return run(spec)
    }
  }
  const first = await execute(gate)
  const probabilities = Array.from(first.arrays.species_probs)
  if (!probabilities.every(p => Number.isFinite(p) && p >= -1e-5 && p <= 1.00001) ||
    Math.abs(probabilities.reduce((a,b) => a+b, 0) - 1) > .001) throw new Error('Invalid species probabilities')
  const [dog,cat] = probabilities
  const detection = { probabilities, engine: first.engine, runMs: first.runMs }
  if (dog + cat < gate.thresholds.accept_pet_prob_gte) throw new NonPetError(detection)
  const species: Pet['species'] = dog >= cat ? 'Dog' : 'Cat'
  const { arrays, engine, runMs } = await execute(vision)
  return { ...postprocess(arrays), engine, runMs, gate: detection, species }
}

export async function analyze(source: File | string): Promise<Photo> {
  if (typeof source !== 'string' && (!['image/jpeg','image/png','image/webp'].includes(source.type) ||
      source.size > 15 * 1024 ** 2)) throw new Error('Use a JPG, PNG or WebP image up to 15 MB.')
  const image = new Image()
  image.src = typeof source === 'string' ? source : URL.createObjectURL(source)
  try {
    await image.decode()
    if (image.width * image.height > 48_000_000) throw new Error('Image too large')
  } catch { throw new Error('Choose a readable image up to 48 megapixels.') }
  finally { if (typeof source !== 'string') URL.revokeObjectURL(image.src) }
  const start = performance.now()
  const rgba = readPixels(image, 224, 224)
  // A single queue protects both sessions across uploads and embedded widgets.
  const job = queue.then(() => infer(rgba))
  queue = job.then(() => {}, () => {})
  const output = await job.catch(error => {
    if (error instanceof NonPetError) throw error
    throw new Error('Photo analysis unavailable. Please retry.')
  })
  return { ...output, image, hash: fingerprint(image), ms: clamp(performance.now() - start, 0, 120000) }
}

export async function loadCatalog() {
  const [vectors, metadata] = await Promise.all([
    fetch(artifactUrl(twins.binary_path)), fetch(artifactUrl(twins.metadata_path)),
  ])
  if (!vectors.ok || !metadata.ok) throw new Error('Missing twin catalog')
  const buffer = await vectors.arrayBuffer()
  const index = new Int8Array(buffer)
  const pets: Pet[] = await metadata.json()
  const dim = vision.outputs.embedding.shape[1]
  if (!pets.length || index.length !== pets.length * dim ||
      pets.some(p => !(p.emb_scale > 0) || !Number.isInteger(p.emb_index) || p.emb_index < 0 || p.emb_index >= pets.length ||
        !index.subarray(p.emb_index * dim, (p.emb_index + 1) * dim).some(v => v !== 0))) {
    throw new Error('Invalid twin catalog')
  }
  return { index, pets }
}
