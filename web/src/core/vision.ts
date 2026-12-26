import { clamp, sigmoid, vision } from './contract'
import { normalize } from './twins'

export interface Analysis {
  score: number
  flags: Record<string, number>
  embedding: Float32Array
  attention: Float32Array
}
export const composition = vision.outputs.composition_logits
const [,, height, width] = vision.input.shape
const pixels = height * width

export function preprocess(rgba: Uint8ClampedArray) {
  if (rgba.length !== pixels * 4) throw new Error('Expected 224 × 224 RGBA')
  const input = new Float32Array(pixels * 3)
  const { normalize_mean, normalize_std } = vision.input
  for (let i = 0; i < pixels; i++) {
    for (let c = 0; c < 3; c++) {
      input[c * pixels + i] = (rgba[i * 4 + c] / 255 - normalize_mean[c]) / normalize_std[c]
    }
  }
  return input
}

export function postprocess(out: Record<string, ArrayLike<number>>): Analysis {
  for (const [name, { shape }] of Object.entries(vision.outputs)) {
    if (out[name]?.length !== shape.reduce((a, b) => a * b) || !Array.from(out[name]).every(Number.isFinite)) {
      throw new Error('Invalid model output ' + name)
    }
  }
  return {
    score: clamp(out.pawpularity[0] * 100, 1, 100),
    flags: Object.fromEntries(composition.flag_names.map((name, i) => [name, sigmoid(out.composition_logits[i])])),
    embedding: normalize(Float32Array.from(out.embedding)),
    attention: Float32Array.from(out.saliency_grid),
  }
}

function focus(grid: Float32Array, smart: boolean) {
  let sum = 0, x = 0, y = 0
  grid.forEach((value, i) => {
    const weight = Math.max(0, value) ** 2
    x += weight * (i % 7 + .5)
    y += weight * (Math.floor(i / 7) + .5)
    sum += weight
  })
  const cx = smart && sum ? x / (7 * sum) : .5
  const cy = smart && sum ? y / (7 * sum) : .5
  return { cx, cy }
}

export function cropBox(w: number, h: number, grid: Float32Array, smart: boolean) {
  const { cx, cy } = focus(grid, smart)
  const size = Math.min(w, h) * (smart ? .9 : 1)
  return { x: clamp(cx * w - size / 2, 0, w - size), y: clamp(cy * h - size / 2, 0, h - size), size }
}

// Both the editor guides and the archival photo windows use this aspect ratio.
export function mountCrop(width: number, height: number, grid: Float32Array, smart: boolean) {
  const { cx, cy } = focus(grid, smart)
  const aspect = 402 / 332
  const w = Math.min(width, height * aspect) * (smart ? .9 : 1)
  const h = w / aspect
  return { x: clamp(cx * width - w / 2, 0, width - w), y: clamp(cy * height - h / 2, 0, height - h), w, h }
}
