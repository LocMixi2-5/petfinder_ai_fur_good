import type { InferenceSession } from 'onnxruntime-web'
import { artifactUrl, twins, vision, clamp } from './core/contract'
import { postprocess, preprocess, mockVision, type Analysis } from './core/vision'
import { dHash } from './core/shield'
import { petImage, type Pet } from './core/twins'
import demo from './demo-index.json'

export interface Photo extends Analysis {
  image: HTMLImageElement
  engine: string
  hash: string
  ms: number
  runMs?: number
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

async function getModel() {
  const r = await fetch(artifactUrl(vision.artifact_path))
  if (r.status === 204 || r.status === 404 || r.headers.get('content-type')?.includes('text/html')) return null
  if (!r.ok) throw new Error('Model unavailable')
  const file = new Uint8Array(await r.arrayBuffer())
  if (!file.length || file.length > vision.max_size_mb * 1024 * 1024) throw new Error('Invalid model size')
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

interface Runtime {
  ort: typeof import('onnxruntime-web')
  file: Uint8Array
  provider: 'webgpu' | 'wasm'
}

async function loadRuntime(): Promise<Runtime | null> {
  const [file, adapter] = await Promise.all([
    getModel(), hardwareAdapter((navigator as Navigator & { gpu?: GPU }).gpu),
  ])
  if (!file) return null
  if (adapter) {
    try {
      const ort = await import('onnxruntime-web/webgpu')
      ort.env.webgpu.adapter = adapter
      return { ort, file, provider: 'webgpu' }
    } catch { /* The smaller CPU runtime can still run the same weights. */ }
  }
  return { ort: await import('onnxruntime-web/wasm'), file, provider: 'wasm' }
}

let runtime: ReturnType<typeof loadRuntime> | undefined
let session: InferenceSession | undefined
let queue = Promise.resolve()

async function infer(rgba: Uint8ClampedArray) {
  const backend = await (runtime ??= loadRuntime())
  if (!backend) return { ...mockVision(rgba), engine: 'Demo model' }
  const { ort, file } = backend
  ort.env.wasm.numThreads = 1
  const tensor = new ort.Tensor('float32', preprocess(rgba), vision.input.shape)
  async function run(provider: Runtime['provider']) {
    if (!session) {
      session = await ort.InferenceSession.create(file, { executionProviders: [provider] })
      // ORT's native WebGPU backend can select its own device after the
      // initial adapter check. Inspect it before dispatching the first run.
      if (provider === 'webgpu') {
        const device = await ort.env.webgpu.device as { adapterInfo?: Adapter['info'] } | undefined
        if (device?.adapterInfo && isSoftware({ info: device.adapterInfo })) throw new Error('Software WebGPU device')
      }
    }
    const start = performance.now()
    const result = await session.run({ [vision.input.name]: tensor })
    const runMs = performance.now() - start
    const arrays: Record<string, Float32Array> = {}
    for (const [name, spec] of Object.entries(vision.outputs)) {
      const t = result[name]
      if (t?.type !== spec.dtype || t.dims.join() !== spec.shape.join()) throw new Error('Model shape mismatch')
      arrays[name] = t.data as Float32Array
    }
    return { ...postprocess(arrays), runMs, engine: provider === 'webgpu' ? 'WebGPU' : 'WASM' }
  }
  try { return await run(backend.provider) } catch (e) {
    if (backend.provider === 'wasm') throw e
    await session?.release().catch(() => {})
    session = undefined
    backend.provider = 'wasm'
    return run(backend.provider)
  }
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
  // One shared session also serves widget photos and local catalog re-embedding.
  const job = queue.then(() => infer(rgba))
  queue = job.then(() => {}, () => {})
  const output = await job.catch(() => ({ ...mockVision(rgba), engine: 'Model error · demo fallback' }))
  return { ...output, image, hash: fingerprint(image), ms: clamp(performance.now() - start, 0, 120000) }
}

export function isDemo(engine: string) {
  return engine !== 'WebGPU' && engine !== 'WASM'
}

export async function loadCatalog(useDemo: boolean) {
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
  // Keep fallback descriptors and trained embeddings in separate vector spaces.
  // Re-embed the local portraits only if the index and active model disagree.
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  const hash = Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('')
  if ((hash === demo.sha256) !== useDemo) {
    for (const pet of pets) {
      const sample = await analyze(petImage(pet))
      if (isDemo(sample.engine) !== useDemo) throw new Error('Inconsistent embedding model')
      pet.emb_scale = Math.max(...sample.embedding.map(Math.abs)) / 127
      index.set(Int8Array.from(sample.embedding, v => Math.round(v / pet.emb_scale)), pet.emb_index * dim)
    }
  }
  return { index, pets }
}
