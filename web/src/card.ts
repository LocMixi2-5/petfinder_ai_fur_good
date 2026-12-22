import type { Photo } from './photos'
import { cropBox } from './core/vision'
import { petImage, type Pet } from './core/twins'

export const themes = [
  { name: 'Sunshine', paper: '#ffdc79', ink: '#f48b32' },
  { name: 'Rose', paper: '#ffb8bd', ink: '#ee6289' },
  { name: 'Lilac', paper: '#c4b4ff', ink: '#9067ee' },
  { name: 'Lagoon', paper: '#98e3d0', ink: '#218477' },
  { name: 'Bluebell', paper: '#a3d4ff', ink: '#438cd4' },
]

export interface Design {
  photo: Photo
  name: string
  twin: Pet
  color: number
  smart: boolean
  unlocked: boolean
}

export async function drawCard(canvas: HTMLCanvasElement, design: Design, hd = false) {
  const { photo, twin, smart, color, unlocked } = design
  const { paper, ink } = themes[color]
  const portrait = new Image()
  portrait.src = petImage(twin)
  await Promise.all([portrait.decode(), document.fonts.load('1000 60px "Nunito Variable"')])
  const scale = hd ? 6 : 3
  canvas.width = 320 * scale
  canvas.height = 400 * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.lineJoin = ctx.lineCap = 'round'
  const navy = '#23213c'
  const rounded = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fillStyle = fill
    ctx.fill()
  }
  const shape = (d: string, fill: string, stroke?: string, width = 1) => {
    const path = new Path2D(d)
    ctx.fillStyle = fill
    ctx.fill(path)
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(path) }
  }
  function star(x: number, y: number, size: number, fill: string) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, size)
    shape('M0 -12 Q2 -2 10 0 Q2 2 0 12 Q-2 2 -10 0 Q-2 -2 0 -12', fill)
    ctx.restore()
  }
  function paw(x: number, y: number, size: number, fill: string) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, size)
    ctx.rotate(-.25)
    ctx.fillStyle = fill
    for (const [a, b, angle] of [[-7, 0, -.38], [-2.6, -4, -.05], [2.6, -4, .05], [7, 0, .38]]) {
      ctx.beginPath()
      ctx.ellipse(a, b, 2, 2.8, angle, 0, Math.PI * 2)
      ctx.fill()
    }
    shape('M-6 6 C-6 3 -2 0 0 0 C2 0 6 3 6 6 S2 8 0 8 S-6 9 -6 6', fill)
    ctx.restore()
  }

  rounded(0, 0, 320, 400, 24, '#fffef9')
  rounded(6, 6, 308, 388, 19, paper)
  const { image } = photo
  const crop = cropBox(image.naturalWidth, image.naturalHeight, photo.attention, smart)
  ctx.save()
  rounded(16, 16, 288, 288, 13, '#fff')
  ctx.clip()
  ctx.drawImage(image, crop.x, crop.y, crop.size, crop.size, 16, 16, 288, 288)
  const shadow = ctx.createLinearGradient(0, 16, 0, 90)
  shadow.addColorStop(0, 'rgba(21,20,47,.23)')
  shadow.addColorStop(1, 'transparent')
  ctx.fillStyle = shadow
  ctx.fillRect(16, 16, 288, 90)
  ctx.restore()

  paw(39, 38, 1, 'white')
  ctx.fillStyle = 'white'
  ctx.font = '1000 14px "Nunito Variable"'
  ctx.fillText('PawSpark', 52, 43)
  star(267, 60, 1.25, '#fff')
  star(281, 44, .6, paper)
  star(42, 197, 1, '#fff')
  star(59, 213, .65, paper)
  shape('M59 99 Q43 89 40 94 Q37 100 59 99 M65 91 Q53 73 51 79 Q49 84 65 91', 'white')

  // Curved paper edge, seal and hand-drawn accents.
  shape('M12 279 C81 259 209 301 308 260 V331 H12Z', paper)
  ctx.save()
  ctx.translate(263, 267)
  ctx.rotate(.16)
  ctx.beginPath()
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16
    const radius = i % 2 ? 29 : 35
    ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius)
  }
  ctx.closePath()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 6
  ctx.stroke()
  ctx.fillStyle = unlocked ? '#26886d' : '#fe7059'
  ctx.fill()
  if (unlocked) shape('M-12 0 L-3 9 L13 -10', 'transparent', 'white', 6)
  else shape('M0 14 C-3 11 -17 2 -16 -6 C-15 -15 -6 -16 0 -9 C6 -16 15 -15 16 -6 C17 2 4 11 0 14', 'white')
  ctx.restore()

  const name = design.name.trim() || 'My pet'
  ctx.textAlign = 'center'
  ctx.font = '1000 53px "Nunito Variable"'
  ctx.fillStyle = navy
  ctx.fillText(name, 160, 333, 210)
  star(38, 314, .84, ink)
  star(282, 340, .8, ink)
  const label = 'Twin with ' + twin.display_name
  ctx.font = '900 16px "Nunito Variable"'
  const length = Math.min(182, ctx.measureText(label).width)
  const cx = 160 - length / 2 - 11
  rounded(cx - 15, 346, 30, 30, 15, 'white')
  ctx.save()
  rounded(cx - 13, 348, 26, 26, 13, '#fff')
  ctx.clip()
  const side = Math.min(portrait.width, portrait.height)
  ctx.drawImage(portrait, (portrait.width - side) / 2, (portrait.height - side) / 2, side, side, cx - 13, 348, 26, 26)
  ctx.restore()
  ctx.fillStyle = navy
  ctx.fillText(label, 179, 367, 182)
  ctx.font = '900 8px "Nunito Variable"'
  ctx.fillStyle = 'rgba(35,33,60,.60)'
  ctx.fillText(unlocked ? 'CARE IMPACT  •  SIMULATED' : 'P A W C A R D   /   P R E V I E W', 160, 387)
}

export async function exportCard(design: Design) {
  if (!design.unlocked) return
  const canvas = document.createElement('canvas')
  await drawCard(canvas, design, true)
  const link = document.createElement('a')
  link.download = 'PawSpark-' + (design.name.trim() || 'PawCard') + '.png'
  link.href = canvas.toDataURL('image/png')
  link.click()
}
