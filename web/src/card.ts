import { milestoneName, rm, type Lang } from './language'
import type { Photo } from './photos'
import { mountCrop } from './core/vision'
import { petImage, type Pet } from './core/twins'
import { allocation, regionFor, topTraits, type Tier } from './core/collectible'
import type { Result } from './core/contract'

export const themes = [
  { name: 'Cotton', paper: '#F6EFE2' },
  { name: 'Rose', paper: '#F7E0D8' },
  { name: 'Lilac', paper: '#EBE4F3' },
  { name: 'Lagoon', paper: '#DBEBE0' },
  { name: 'Bluebell', paper: '#DFEAF2' },
]

export interface Design {
  photo: Photo
  name: string
  twin: Pet
  color: number
  smart: boolean
  tier: Tier
  receipt?: Result
  lang: Lang
}

const W = 1080, H = 1350
const ink = '#1E3F35', accent = '#B85A3A', gold = '#B68B46', card = '#FFFDF8'
const sage = '#E2EAE3', muted = '#6E655A', rule = '#CFC2AC'
const serif = 'Georgia, "Times New Roman", serif'
const sans = '"DM Sans", "Segoe UI", sans-serif'
const tau = Math.PI * 2
type Ctx = CanvasRenderingContext2D

let grain: HTMLCanvasElement | undefined
function paperTexture() {
  if (grain) return grain
  grain = document.createElement('canvas')
  grain.width = grain.height = 160
  const ctx = grain.getContext('2d')!
  // Fixed coordinates keep the paper grain stationary during live edits.
  let seed = 42
  function next() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = i % 2 ? '#725C3E' : '#FFFDF5'
    ctx.globalAlpha = next() * .085
    ctx.fillRect(next() * 160, next() * 160, next() > .8 ? 2 : 1, 1)
  }
  return grain
}

function box(c: Ctx, x: number, y: number, w: number, h: number, radius: number, color: string, stroke?: string) {
  c.beginPath()
  c.roundRect(x, y, w, h, radius)
  c.fillStyle = color
  c.fill()
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = 1.5
    c.stroke()
  }
}

function circle(c: Ctx, x: number, y: number, r: number, fill: string, outline?: string, weight = 1.5) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
  if (outline) {
    c.lineWidth = weight
    c.strokeStyle = outline
    c.stroke()
  }
}

function line(c: Ctx, x: number, y: number, endX: number, endY: number, color = rule) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(endX, endY)
  c.lineWidth = 1.5
  c.strokeStyle = color
  c.stroke()
}

function text(c: Ctx, value: string, x: number, y: number, font: string, color: string,
  align: CanvasTextAlign = 'left', maxWidth = W, spacing = 0) {
  c.save()
  c.font = font
  c.textAlign = align
  c.fillStyle = color
  c.letterSpacing = spacing + 'px'
  c.fillText(value, x, y, maxWidth)
  c.restore()
}

function frame(c: Ctx, paper: string, unlocked: boolean) {
  c.fillStyle = paper
  c.fillRect(0, 0, W, H)
  c.fillStyle = c.createPattern(paperTexture(), 'repeat')!
  c.fillRect(0, 0, W, H)
  const foil = c.createLinearGradient(0, 0, W, H)
  foil.addColorStop(0, '#9E7531')
  foil.addColorStop(.5, '#D7B26A')
  foil.addColorStop(1, '#9E7531')
  c.strokeStyle = unlocked ? foil : ink
  c.lineWidth = unlocked ? 5 : 2.5
  c.strokeRect(36, 36, W - 72, H - 72)
  c.strokeStyle = unlocked ? ink : gold
  c.lineWidth = unlocked ? 2 : 1.5
  if (!unlocked) c.setLineDash([6, 5])
  c.strokeRect(48, 48, W - 96, H - 96)
  c.setLineDash([])
  for (const x of [48, W - 48]) for (const y of [48, H - 48]) {
    const trim = unlocked ? gold : ink
    circle(c, x, y, 15, paper)
    c.save()
    c.translate(x, y)
    c.rotate(Math.PI / 4)
    c.strokeStyle = trim
    c.lineWidth = 2.4
    c.strokeRect(-8, -8, 16, 16)
    circle(c, 0, 0, 3.5, trim)
    c.restore()
  }
}

function header(c: Ctx, serial: string, design: Design) {
  text(c, 'PETFINDER.MY · AI FUR GOOD', 77, 88, '750 16px ' + sans, muted, 'left', 420, 2)
  text(c, serial, W - 77, 88, '750 16px ' + sans, muted, 'right', 420, 2)
  text(c, 'TajaEkor', 540, 139, 'bold 62px ' + serif, ink, 'center')
  for (const x of [354, 726]) {
    c.save()
    c.translate(x, 122)
    c.fillStyle = gold
    c.fill(new Path2D('M0 -14 L4 -4 L13 0 L4 4 L0 14 L-4 4 L-13 0 L-4 -4Z'))
    c.restore()
  }
  const partial = design.receipt?.completed_milestones_count === 0
  const heading = design.lang === 'ms' ? (partial ? 'Sijil Sumbangan Penjagaan' : 'Sijil Pencapaian Sasaran Penjagaan')
    : (partial ? 'Care Contribution Certificate' : 'Milestone Completion Certificate')
  text(c, heading, 540, 170, 'italic 22px ' + serif, accent, 'center')
  line(c, 76, 192, 507, 192)
  line(c, 573, 192, 1004, 192)
  c.save()
  c.translate(540, 192)
  for (let i = 0; i < 5; i++) {
    c.rotate(tau / 5)
    c.beginPath()
    c.ellipse(0, -8, 4, 7, 0, 0, tau)
    c.fillStyle = accent
    c.fill()
  }
  circle(c, 0, 0, 4, gold)
  c.restore()
}

function mount(c: Ctx, design: Design, image: HTMLImageElement, owner: boolean) {
  const { twin, photo } = design
  const ms = design.lang === 'ms'
  const x = owner ? 76 : 562
  c.save()
  c.translate(x, 214)
  c.save()
  c.shadowColor = 'rgba(30,63,53,.15)'
  c.shadowBlur = 18 * c.getTransform().a
  c.shadowOffsetY = 8 * c.getTransform().a
  box(c, 0, 0, 442, 448, 8, card, '#DDD1BC')
  c.restore()

  const crop = mountCrop(image.naturalWidth, image.naturalHeight, photo.attention, owner && design.smart)
  c.save()
  box(c, 20, 20, 402, 332, 6, card)
  c.clip()
  c.drawImage(image, crop.x, crop.y, crop.w, crop.h, 20, 20, 402, 332)
  c.restore()
  c.fillStyle = design.receipt ? gold : ink
  c.fill(new Path2D('M17 17h25l-25 25Z M425 17h-25l25 25Z'))
  if (!owner && twin.unadopted_risk_p4 > .4) {
    box(c, 36, 38, 160, 32, 16, accent)
    text(c, ms ? 'MENUNGGU LAMA' : 'LONGER WAIT', 116, 59, '800 14px ' + sans, card, 'center', 141, 1)
  }
  const badgeWidth = owner ? 111 : 77
  const title = owner ? design.name.trim() || (ms ? 'Haiwan anda' : 'Your Pet') : twin.display_name
  const sub = owner ? ms ? 'Padanan pada peranti' : 'Companion · On-device match' : (ms ? 'Padanan · #' : 'Rescue Twin · #') + twin.pet_id.toUpperCase()
  text(c, title, 22, 397, 'bold 34px ' + serif, ink, 'left', 388 - badgeWidth)
  text(c, sub, 22, 426, '500 18px ' + sans, muted, 'left', 400)
  box(c, 422 - badgeWidth, 371, badgeWidth, 30, 15, owner ? sage : accent)
  text(c, owner ? (ms ? 'HAIWAN ANDA' : 'YOUR PET') : (ms ? 'PADANAN' : 'TWIN'), 422 - badgeWidth / 2, 391, '800 14px ' + sans,
    owner ? ink : card, 'center', badgeWidth - 12, 1)
  c.restore()
}

function insights(c: Ctx, { photo, twin, lang }: Design) {
  const ms = lang === 'ms'
  circle(c, 540, 400, 35, card, gold, 3)
  circle(c, 540, 400, 28, card, rule)
  c.fillStyle = accent
  c.fill(new Path2D('M540 414 C513 395 532 379 540 393 C548 379 567 395 540 414'))
  box(c, 76, 686, 928, 152, 12, '#EFE6D5B0', '#DDCFB7')
  const score = Math.round(photo.score)
  circle(c, 168, 752, 51, card)
  circle(c, 168, 752, 45, card, '#E4DAC8', 8)
  c.beginPath()
  c.arc(168, 752, 45, -tau / 4, -tau / 4 + score * tau / 100)
  c.lineWidth = 8
  c.lineCap = 'round'
  c.strokeStyle = ink
  c.stroke()
  text(c, String(score), 168, 760, 'bold 37px ' + serif, ink, 'center')
  text(c, '/100', 168, 780, '700 14px ' + sans, muted, 'center')
  text(c, 'PAWPULARITY', 168, 824, '800 14px ' + sans, ink, 'center', 156, 1.4)
  line(c, 260, 707, 260, 817)
  const source = 'ONNX / ' + photo.engine.toUpperCase()
  text(c, (ms ? '3 CIRI FOTO UTAMA  ·  ' : 'TOP 3 PHOTO TRAITS  ·  ') + source, 286, 717, '750 16px ' + sans, muted, 'left', 690, 1.55)
  let x = 286
  c.font = '700 19px ' + sans
  for (const trait of topTraits(photo.flags,lang)) {
    const width = c.measureText(trait).width + 49
    box(c, x, 731, width, 40, 20, sage, '#8FA397')
    circle(c, x + 18, 751, 5, accent)
    text(c, trait, x + 31, 758, c.font, ink)
    x += width + 13
  }
  const state = twin.state_name.toUpperCase() + ' · MY'
  c.font = '750 16px ' + sans
  const width = c.measureText(state).width + state.length + 52
  box(c, 286, 784, width, 36, 6, ink)
  circle(c, 305, 799, 6, gold)
  c.fillStyle = gold
  c.fill(new Path2D('M299 800h12l-6 10Z'))
  circle(c, 305, 799, 2, ink)
  text(c, state, 320, 808, c.font, card, 'left', width - 44, 1)
  text(c, ms ? 'Malaysia · ' + (twin.rescuer_type === 'Shelter' ? 'Pusat perlindungan' : 'Penyelamat individu') :
    regionFor(twin.state_name).region + ' · ' + twin.rescuer_type, 305 + width, 808,
    '550 17px ' + sans, muted, 'left', 670 - width)
}

function ticket(c: Ctx, design: Design, date: string, paper: string) {
  const { tier, receipt, twin } = design
  const ms = design.lang === 'ms'
  const done = receipt?.allocations.filter(a => a.completed_now) ?? []
  const lines = done.length ? done : receipt?.allocations ?? []
  box(c, 76, 860, 928, 226, 12, card, rule)
  c.setLineDash([5, 5])
  box(c, 87, 871, 906, 204, 8, 'transparent', '#B68B4699')
  c.setLineDash([])
  for (const x of [76, 1004]) {
    circle(c, x, 973, 14, paper)
    const start = x === 76 ? -Math.PI / 2 : Math.PI / 2
    c.beginPath()
    c.arc(x, 973, 14, start, start + Math.PI)
    c.strokeStyle = rule
    c.stroke()
  }
  const label = receipt ? (done.length ? (ms ? 'SASARAN TERCAPAI' : 'COMPLETED MILESTONES') : (ms ? 'SUMBANGAN SEPARA' : 'IN PROGRESS'))
    : (ms ? 'PRATONTON DEDIKASI' : 'DEDICATION PREVIEW')
  text(c, label, 117, 903, '800 16px ' + sans, accent, 'left', 624, 1.5)
  const title = lines.length ? milestoneName(lines[0].milestone_id, design.lang) : (ms ? tier.label_ms : tier.label)
  text(c, rm(tier.amount_myr) + '  ·  ' + title, 117, 946, 'bold 35px ' + serif, ink, 'left', 620)
  const extra = lines.slice(1).map(a => a.pet_id + ' · ' + milestoneName(a.milestone_id, design.lang))
  const detail = extra.length ? '+ ' + extra.join('  /  ') : (ms ? 'Penjagaan untuk ' : 'Care for ') + twin.display_name
  text(c, detail, 117, 979, '600 20px ' + sans, ink, 'left', 626)
  text(c, receipt ? (ms ? 'Padanan CSR ' : 'CSR match ') + rm(receipt.csr_match_myr) + '  ·  ' +
    (ms ? 'Jumlah penjagaan ' : 'Total care ') + rm(receipt.csr_match_myr + receipt.receipt.shelter_share_myr)
    : (ms ? 'Simulasi sahaja · Padanan CSR tertakluk kepada baki dana' : 'Simulation only · CSR match subject to available funds'),
    117, 1010, '600 19px ' + sans, accent, 'left', 626)
  const dedication = (design.name.trim() || (ms ? 'Haiwan anda' : 'Your Pet')) + ' & ' + twin.display_name
  text(c, dedication + '  ·  ' + date, 117, 1053, 'italic 19px ' + serif, muted, 'left', 617)

  c.save()
  c.translate(865, 973)
  c.rotate(-.14)
  const stamp = receipt ? accent : '#796E5F'
  circle(c, 0, 0, 84, card, stamp, 3.5)
  c.setLineDash([4, 4])
  circle(c, 0, 0, 75, card, stamp)
  c.setLineDash([])
  text(c, 'MALAYSIA', 0, -43, '800 13px ' + sans, stamp, 'center', 100, 2)
  text(c, receipt ? (ms ? 'PENJAGAAN' : 'CARE IMPACT') : (ms ? 'PRATONTON' : 'PREVIEW STAMP'), 0, -24, '800 12px ' + sans, stamp, 'center', 125, 1)
  text(c, 'RM ' + tier.amount_myr, 0, 10, 'bold 34px ' + serif, stamp, 'center')
  line(c, -48, 21, 48, 21, stamp)
  text(c, receipt ? (ms ? 'SIMULASI' : 'SIMULATED') : (ms ? 'DRAF' : 'DRAFT'), 0, 43, '800 13px ' + sans, stamp, 'center', 112, 1)
  c.restore()
}

function proceeds(c: Ctx, { tier, receipt: result, lang }: Design) {
  const receipt = result?.receipt
  const ms = lang === 'ms'
  const parts = allocation(tier)
  const colors = [ink, gold, accent]
  const labels = ms ? ['Penjagaan haiwan','Operasi platform','Anggaran fi bayaran'] : ['Shelter care · meals, vet & TNR', 'Platform & matching', 'Gateway estimate']
  const paid = receipt && [receipt.shelter_share_myr, receipt.platform_share_myr, receipt.gateway_est_myr]
  text(c, ms ? 'PECAHAN SUMBANGAN' : 'TRANSPARENT PROCEEDS SPLIT', 76, 1127, '800 17px ' + sans, ink, 'left', 485, 1.4)
  text(c, 'RM ' + tier.amount_myr.toFixed(2) + (ms ? ' jumlah · simulasi' : ' total · simulated allocation'), 1004, 1127,
    '600 16px ' + sans, muted, 'right')
  c.save()
  box(c, 76, 1142, 928, 24, 12, ink)
  c.clip()
  let x = 76
  parts.forEach(({ pct }, i) => {
    c.fillStyle = colors[i]
    const width = 928 * pct / 100
    c.fillRect(x, 1142, width, 24)
    if (i) line(c, x, 1142, x, 1166, card)
    x += width
  })
  c.restore()
  parts.forEach(({ pct, amount }, i) => {
    const col = [76, 460, 756][i]
    box(c, col, 1187, 15, 15, 3, colors[i])
    text(c, pct + '% · RM ' + (paid?.[i] ?? amount).toFixed(2), col + 25, 1202, 'bold 23px ' + serif, ink)
    text(c, labels[i], col + 25, 1227, '500 17px ' + sans, muted)
  })
  line(c, 76, 1248, 1004, 1248)
  text(c, ms ? 'TajaEkor · Foto kekal pada peranti anda' : 'TajaEkor · Photos stay on your device', 76, 1279, '550 16px ' + sans, muted)
  text(c, receipt ? 'HD · ' + result?.pledge_id.slice(0,12) : (ms ? 'PRATONTON · TAJA UNTUK HD' : 'PREVIEW · SPONSOR TO UNLOCK HD'), 1004, 1279,
    '800 15px ' + sans, receipt ? gold : accent, 'right', 530, 1)
}

function watermark(c: Ctx, ms: boolean) {
  c.save()
  c.beginPath()
  c.rect(50, 50, W - 100, H - 100)
  c.clip()
  c.translate(W / 2, H / 2)
  c.rotate(-.46)
  c.globalAlpha = .11
  for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) {
    text(c, ms ? 'TAJAEKOR · PRATONTON' : 'TAJAEKOR PREVIEW  ·  UNLOCK HD', j * 575 + (i % 2) * 200, i * 192,
      '800 30px ' + sans, ink, 'center')
  }
  c.restore()
  box(c, 361, 30, 358, 36, 18, ink)
  text(c, ms ? 'PRATONTON PERCUMA' : 'FREE PREVIEW · WATERMARKED', 540, 53, '800 15px ' + sans, card, 'center', 330, 1.25)
}

export async function drawCard(canvas: HTMLCanvasElement, design: Design, hd = false) {
  const portrait = new Image()
  portrait.src = petImage(design.twin)
  await Promise.all([portrait.decode(), document.fonts.load('700 19px ' + sans)])
  canvas.width = hd ? W : 960
  canvas.height = hd ? H : 1200
  const c = canvas.getContext('2d')!
  c.scale(canvas.width / W, canvas.height / H)
  c.imageSmoothingQuality = 'high'
  const paper = themes[design.color].paper
  const when = design.receipt ? new Date(design.receipt.receipt.timestamp_utc) : new Date()
  const date = when.toLocaleDateString(design.lang + '-MY', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' })
  const { code } = regionFor(design.twin.state_name)
  const id = design.twin.pet_id.replace(/[^a-z0-9]/gi, '').toUpperCase()
  frame(c, paper, !!design.receipt)
  header(c, 'MY-' + code + '-' + date.slice(-4) + '-' + id, design)
  mount(c, design, design.photo.image, true)
  mount(c, design, portrait, false)
  insights(c, design)
  ticket(c, design, date, paper)
  proceeds(c, design)
  if (!design.receipt) watermark(c, design.lang === 'ms')
}

export async function exportCard(design: Design) {
  if (!design.receipt) return
  const canvas = document.createElement('canvas')
  await drawCard(canvas, design, true)
  const link = document.createElement('a')
  link.download = 'TajaEkor-' + (design.name.trim() || 'Certificate') + '-RM' + design.tier.amount_myr + '.png'
  link.href = canvas.toDataURL('image/png')
  link.click()
}
