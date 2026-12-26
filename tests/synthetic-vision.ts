import { clamp, twins, vision } from '../web/src/core/contract'
import { postprocess, type Analysis } from '../web/src/core/vision'
const [,, height, width] = vision.input.shape
const pixels = height * width

// Synthetic diagnostics. The demo index uses the same 8×8 luminance / chroma descriptor.
export function mockVision(rgba: Uint8ClampedArray): Analysis {
  const embedding = new Float32Array(twins.embedding_dim)
  const attention = new Float32Array(49)
  let sharpness = 0
  let brightness = 0
  for (let i = 0; i < pixels; i++) {
    const x = i % width, y = Math.floor(i / width)
    const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]
    const light = (.299 * r + .587 * g + .114 * b) / 255
    brightness += light
    const edge = x > 0 ? Math.abs(g - rgba[(i - 1) * 4 + 1]) / 255 : 0
    sharpness += edge
    const cell = Math.floor(y / 28) * 8 + Math.floor(x / 28)
    embedding[cell] += .12 + light
    embedding[cell + 64] += (r - b) / 255
    attention[Math.floor(y / 32) * 7 + Math.floor(x / 32)] += .01 + edge
  }
  const detail = clamp(sharpness / pixels * 32)
  const exposure = 1 - Math.abs(brightness / pixels - .5) * 2
  for (let i = 0; i < 49; i++) attention[i] /= 1 + Math.hypot(i % 7 - 3, Math.floor(i / 7) - 3)
  return postprocess({
    pawpularity: [.46 + .26 * detail + .21 * exposure],
    composition_logits: [detail * 4 - 1, exposure * 4 - 1, exposure * 4 - .7, 1.1, -.8, -1.5,
      -2, -3, -2.5, .6 - exposure * 3, -3, 1 - detail * 4],
    embedding, saliency_grid: attention.map(v => v / Math.max(...attention)),
  })
}
