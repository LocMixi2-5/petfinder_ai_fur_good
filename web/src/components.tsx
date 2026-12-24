import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Crop, Eye, Upload, X } from 'lucide-react'
import { analyze, type Photo } from './photos'
import { artifactUrl } from './core/contract'
import { cropBox, mountCrop } from './core/vision'
import type { Model } from './core/trees'

export function useModel(spec: { artifact_path: string; feature_order: string[]; max_size_mb: number }) {
  const [model, setModel] = useState<Model>()
  const [error, setError] = useState('')
  useEffect(() => {
    const url = artifactUrl(spec.artifact_path)
    fetch(url).then(async response => {
      const buf = await response.arrayBuffer()
      if (!response.ok || buf.byteLength > spec.max_size_mb * 1024 ** 2) throw new Error()
      const data: Model = JSON.parse(new TextDecoder().decode(buf))
      if (!data.tree_info.length || data.feature_names.join() !== spec.feature_order.join()) throw new Error()
      setModel(data)
    }).catch(() => setError('We couldn’t load the AI helper. Please refresh the page and try again.'))
  }, [spec])
  return { model, error }
}

export function usePhoto(sample: string) {
  const [photo, setPhoto] = useState<Photo>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(true)
  const latest = useRef(0)
  async function load(file: File | string) {
    const id = ++latest.current
    setPending(true)
    setError('')
    try {
      const result = await analyze(file)
      if (id === latest.current) setPhoto(result)
    } catch (e) {
      if (id === latest.current) setError((e as Error).message)
    } finally { if (id === latest.current) setPending(false) }
  }
  useEffect(() => { void load(sample) }, [sample])
  return { photo, error, pending, load }
}

export function UploadButton({ state, label = 'Upload photo' }: { state: ReturnType<typeof usePhoto>; label?: string }) {
  const input = useRef<HTMLInputElement>(null)
  return <>
    <button className="tint btn" disabled={state.pending} onClick={() => input.current?.click()}>
      <Upload size={16} strokeWidth={2.5}/><span>{state.pending ? 'Reading…' : label}</span>
    </button>
    <input type="file" hidden aria-label={label} ref={input} accept="image/png,image/jpeg,image/webp"
      onChange={e => { const file = e.target.files?.[0]; if (file) void state.load(file); e.target.value = '' }} />
  </>
}

export function Portrait({ photo, smart = false, toggle, heatmap = false, toggleHeatmap }: {
  photo?: Photo; smart?: boolean; toggle?: () => void; heatmap?: boolean; toggleHeatmap?: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!photo || !canvas.current) return
    const { image, attention } = photo
    const ctx = canvas.current.getContext('2d')!
    const w = image.naturalWidth, h = image.naturalHeight
    const { x, y, size } = cropBox(w, h, attention, smart)
    const crop = toggle ? mountCrop(w, h, attention, smart) : { x, y, w: size, h: size }
    const side = Math.max(crop.w, Math.min(w, h))
    const left = Math.max(0, Math.min(w - side, crop.x + (crop.w - side) / 2))
    const top = h < side ? (h - side) / 2 : Math.max(0, Math.min(h - side, crop.y + (crop.h - side) / 2))
    ctx.clearRect(0, 0, 480, 480)
    ctx.drawImage(image, left, top, side, side, 0, 0, 480, 480)
    if (heatmap && attention.length === 49) {
      const heat = document.createElement('canvas')
      heat.width = 7
      heat.height = 7
      const hctx = heat.getContext('2d')!
      const imgData = hctx.createImageData(7, 7)
      let maxV = 0.001
      for (let i = 0; i < 49; i++) if (attention[i] > maxV) maxV = attention[i]
      for (let i = 0; i < 49; i++) {
        const v = Math.max(0, Math.min(1, attention[i] / maxV))
        const p = i * 4
        imgData.data[p] = 246
        imgData.data[p + 1] = Math.round(90 + (1 - v) * 140)
        imgData.data[p + 2] = Math.round(40 + (1 - v) * 50)
        imgData.data[p + 3] = Math.round(Math.pow(v, 1.35) * 175)
      }
      hctx.putImageData(imgData, 0, 0)
      ctx.save()
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      const dx = -left / side * 480
      const dy = -top / side * 480
      const dw = w / side * 480
      const dh = h / side * 480
      ctx.drawImage(heat, dx, dy, dw, dh)
      ctx.restore()
    }
    if (!smart) return
    ctx.save()
    ctx.translate((crop.x - left) / side * 480, (crop.y - top) / side * 480)
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#fff'
    ctx.shadowColor = '#0005'
    ctx.shadowBlur = 4
    for (let i = 0; i < 4; i++) {
      ctx.beginPath()
      ctx.moveTo(0, 40)
      ctx.arcTo(0, 0, 40, 0, 16)
      ctx.lineTo(40, 0)
      ctx.stroke()
      ctx.translate((i % 2 ? crop.h : crop.w) * 480 / side, 0)
      ctx.rotate(Math.PI / 2)
    }
    ctx.restore()
  }, [photo, smart, heatmap])
  return <div className="portrait">
    <canvas width={480} height={480} ref={canvas} aria-label="Pet photo" />
    <div className="contents">{(toggle || toggleHeatmap) && <div className="portrait-controls">
      <div className="contents">{toggle && <button aria-pressed={smart} onClick={toggle} className="crop-control">
        <Crop size={13}/><span>Smart crop</span><span className="contents">{smart && <Check size={12}/>}</span>
      </button>}</div>
      <div className="contents">{toggleHeatmap && <button aria-pressed={heatmap} onClick={toggleHeatmap} className="crop-control">
        <Eye size={13}/><span>AI attention</span><span className="contents">{heatmap && <Check size={12}/>}</span>
      </button>}</div>
    </div>}</div>
  </div>
}

export function Modal({ title, close, children, wide = false }: {
  title: string; close: () => void; children: ReactNode; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} aria-label={title} className={wide ? 'wide' : ''} onCancel={e => { e.preventDefault(); close() }}
    onClick={e => { if (e.target === ref.current) close() }}>
    <div className="dialog-body">
      <div className="row mb-5"><h2><span>{title}</span></h2>
        <button aria-label="Close" className="icon-btn" onClick={close}><X size={20}/></button>
      </div>
      <div className="contents">{children}</div>
    </div>
  </dialog>
}
export function ErrorText({ message }: { message: string }) {
  return message ? <p className="error" role="alert">{message}</p> : null
}
