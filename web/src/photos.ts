import type { InferenceSession } from 'onnxruntime-web'
import { artifactUrl, vision, clamp } from './core/contract'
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
  const ctx = canvas.getContext('2d')!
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

let weights: ReturnType<typeof getModel> | undefined
let session: InferenceSession | undefined
let provider = 'gpu' in navigator && navigator.gpu ? 'webgpu' : 'wasm'
let queue = Promise.resolve()

async function infer(rgba: Uint8ClampedArray) {
  const file = await (weights ??= getModel())
  if (!file) return { ...mockVision(rgba), engine: 'Demo model' }
  const ort = await import('onnxruntime-web/webgpu')
  ort.env.wasm.numThreads = 1
  const tensor = new ort.Tensor('float32', preprocess(rgba), vision.input.shape)
  async function run() {
    session ??= await ort.InferenceSession.create(file!, { executionProviders: [provider] })
    const start = performance.now()
    const result = await session.run({ [vision.input.name]: tensor })
    const runMs = performance.now() - start
    const arrays: Record<string, Float32Array> = {}
    for (const [name, spec] of Object.entries(vision.outputs)) {
      const t = result[name]
      if (t?.type !== spec.dtype || t.dims.join() !== spec.shape.join()) throw new Error('Model shape mismatch')
      arrays[name] = t.data as Float32Array
    }
    return { ...postprocess(arrays), runMs, engine: provider === 'wasm' ? 'WASM' : 'WebGPU' }
  }
  try { return await run() } catch (e) {
    if (provider === 'wasm') throw e
    await session?.release().catch(() => {})
    session = undefined
    provider = 'wasm'
    return run()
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
  const [vectors, metadata] = await Promise.all([fetch('/models/twin_index_int8.bin'), fetch('/models/twin_catalog.json')])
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
