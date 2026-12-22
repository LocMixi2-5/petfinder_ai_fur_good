import { useEffect, useState, useRef, useMemo } from 'react'
import { ArrowLeftRight, Cat, Check, ChevronDown, Dog, Download, Heart,
  MapPin, Maximize2, Pencil, Sparkles, LockKeyhole, ShieldCheck, ScanLine } from 'lucide-react'
import { ErrorText, Modal, Portrait, UploadButton, usePhoto } from './components'
import { composition } from './core/vision'
import { rankTwins, petImage, type Match, type Pet } from './core/twins'
import { clamp, percent, states } from './core/contract'
import { type Design, drawCard, themes, exportCard } from './card'
import { Checkout } from './Checkout'
import { isDemo, loadCatalog, type Photo } from './photos'

function Insights({ photo }: { photo: Photo }) {
  const [open, setOpen] = useState(false)
  const flags = composition.flag_names
  const weak = composition.positive_flags.filter(f => photo.flags[f] < .5)
  const warnings = composition.warning_flags.filter(f => photo.flags[f] >= .5)
  return <div className="insights">
    <div className="row">
      <span className="score-label"><Sparkles size={18} fill="#d9ceff"/> Pawpularity
        <strong>{Math.round(photo.score)}<span>/100</span></strong></span>
      <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
        Photo insights <ChevronDown size={16} className={open ? 'rotate-180' : ''}/>
      </button>
    </div>
    <div className="meter"><div style={{ width: photo.score + '%' }}/></div>
    {open && <div className="mt-4">
      <p>{warnings.length ? 'Try one clear, steady shot without text or obstructions.' : weak.length
        ? 'Frame the whole face at eye level and move a little closer.' : 'Keep the eyes in focus and use soft light for a clear portrait.'}</p>
      <div className="flag-grid">{flags.map(name => <div key={name} className={
        photo.flags[name] < .5 ? '' : warnings.includes(name) ? 'warning' : 'positive'
      }>{name} <b>{percent(photo.flags[name])}</b></div>)}</div>
      <small>{photo.engine} · {Math.round(photo.ms)} ms · Composition probabilities</small>
    </div>}
  </div>
}

function TwinDetails({ twin, gift = 0 }: { twin: Match; gift?: number }) {
  const raised = twin.care_raised_myr + gift
  return <>
    <div className="flex items-center gap-4">
      <div className="avatar"><img src={petImage(twin)} alt={twin.display_name}/><span><Heart size={14} fill="currentColor"/></span></div>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-x-3 items-center mb-1">
          <h3 className="twin-name">{twin.display_name}</h3>
          <span className="match">{percent(clamp(twin.similarity))} match</span>
        </div>
        <p>{twin.breed_label} · {twin.age_months} months</p>
        <p className="flex items-center gap-1 mt-1"><MapPin size={15}/>{twin.state_name}, MY</p>
      </div>
    </div>
    <div className="funding">
      <div className="row"><span><b>RM {raised.toLocaleString('en-MY')}</b> of RM {twin.care_goal_myr} raised</span>
        <strong>{percent(raised / twin.care_goal_myr)}</strong></div>
      <div className="meter"><div style={{ width: percent(clamp(raised / twin.care_goal_myr)) }}/></div>
    </div>
  </>
}

function TwinPicker({ matches, selected, select, close }: {
  matches: Match[]; selected: string; select: (id: string) => void; close: () => void
}) {
  const [region, setRegion] = useState(0)
  return <Modal title="Choose a rescue twin" close={close}>
    <div className="stack">
      <p>Synthetic profiles ranked by visual similarity (55%), adoption delay risk (35%) and remaining need (10%).</p>
      <select aria-label="Filter by state" value={region} onChange={e => setRegion(+e.target.value)}>
        <option value="0">All states</option>
        {states.filter(s => matches.some(p => p.state_id === s.id)).map(s => <option value={s.id} key={s.id}>{s.name}</option>)}
      </select>
      {matches.filter(p => !region || p.state_id === region).map(p =>
        <button key={p.pet_id} aria-pressed={p.pet_id === selected} className="choice" onClick={() => select(p.pet_id)}>
          <img className="rounded-full w-14 h-14 object-cover" src={petImage(p)} alt=""/>
          <div className="flex-1"><b>{p.display_name} · {percent(clamp(p.similarity))} match</b>
            <div>{p.state_name} · {percent(p.unadopted_risk_p4)} delay risk</div>
            <small>RM {p.care_goal_myr - p.care_raised_myr} still needed</small></div><span className="radio"/>
        </button>)}
    </div>
  </Modal>
}

function Preview({ design }: { design: Design }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const buffer = document.createElement('canvas')
    drawCard(buffer, design).then(() => {
      const el = canvas.current
      if (!active || !el) return
      el.width = buffer.width
      el.height = buffer.height
      el.getContext('2d')!.drawImage(buffer, 0, 0)
      setError('')
    }).catch(() => { if (active) setError('Card artwork is unavailable.') })
    return () => { active = false }
  }, [design])
  return <><canvas className="pawcard" aria-label={'PawCard for ' + design.name + ' with ' + design.twin.display_name}
    ref={canvas}/><ErrorText message={error}/></>
}

function Doodles() {
  return <svg className="doodles" aria-hidden="true" viewBox="0 0 560 480" fill="none" preserveAspectRatio="xMidYMid meet" strokeLinecap="round">
    <g stroke="#aa94e7" strokeWidth="3.4" strokeLinejoin="round">
      <path d="M69 126 Q72 150 89 151 Q72 154 69 175 Q65 154 49 152 Q66 148 69 126Z"/>
      <path d="M93 108V128M84 118H103M477 351v28m-13-14h26"/>
      <path d="M505 327 Q507 341 518 343 Q508 345 505 359 Q503 346 492 344 Q503 341 505 327Z"/>
    </g>
    <g stroke="#fff" strokeWidth="5">
      <path d="M455 111q14 -22 21 -27M467 124l31 -12M474 141l19 3"/>
      <path d="M69 362q-19 -20 -31 -3t35 46q37 -54 14 -59q-14 -2 -18 16Z" strokeLinejoin="round"/>
    </g>
    <path d="M-10 285c45 29 98 17 85 -13c-11 -24 -44 5 -13 35q12 12 42 18M460 234c40 -40 72 -10 55 10c-17 17 -38 -16 -14 -34c21 -17 39 -6 68 -27"
      stroke="#b39ce7" strokeWidth="3" strokeDasharray="6 9"/>
  </svg>
}

export function Studio() {
  const state = usePhoto('/pets/milo.jpg')
  const { photo } = state
  const [name, setName] = useState('Milo')
  const [species, setSpecies] = useState<Pet['species']>('Dog')
  const [smart, setSmart] = useState(true)
  const [color, setColor] = useState(0)
  const [dialog, setDialog] = useState('')
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')
  const [catalog, setCatalog] = useState<{ index: Int8Array; pets: Pet[] }>()
  const [gift, setGift] = useState<{ photo: Photo; id: string; amount: number }>()
  const demo = photo && isDemo(photo.engine)
  useEffect(() => {
    if (demo === undefined) return
    let active = true
    setCatalog(undefined)
    setError('')
    loadCatalog(demo).then(data => { if (active) setCatalog(data) })
      .catch(() => { if (active) setError('Check the local Rescue Twin catalog and index.') })
    return () => { active = false }
  }, [demo])
  const matches = useMemo(() => photo && catalog ? rankTwins(photo.embedding, catalog.index, catalog.pets, species) : [],
    [photo, catalog, species])
  const twin = matches.find(p => p.pet_id === selected) ?? matches[0]
  const unlocked = !!gift && gift.photo === photo && gift.id === twin?.pet_id
  const design = useMemo(() => photo && twin ? { photo, twin, name, color, smart, unlocked } : null,
    [photo, twin, name, color, smart, unlocked])
  const close = () => setDialog('')
  useEffect(() => { setSelected('') }, [photo, species])
  return <div className="studio grid gap-6">
    <div className="flex flex-col gap-5 min-w-0">
      <section className="panel editor">
        <div className="row panel-heading">
          <h2><span className="step">1</span>Your pet</h2>
          <UploadButton state={state}/>
        </div>
        <ErrorText message={state.error}/>
        <div className="pet-form">
          <Portrait photo={photo} smart={smart} toggle={() => setSmart(!smart)}/>
          <div className="fields">
            <label>Pet name<span className="relative block">
              <input value={name} placeholder="My pet" maxLength={20} onChange={e => setName(e.target.value)}/>
              <Pencil className="field-icon" size={16}/>
            </span></label>
            <fieldset><legend>Species</legend>
              <div className="seg">{(['Dog', 'Cat'] as const).map(s =>
                <button key={s} aria-pressed={s === species} onClick={() => setSpecies(s)}>
                  {s === 'Dog' ? <Dog size={19}/> : <Cat size={19}/>}{s}
                </button>)}</div>
            </fieldset>
          </div>
        </div>
        {photo && <Insights photo={photo}/>}
      </section>
      <section className="panel twin-panel">
        <div className="row panel-heading">
          <h2><span className="step">2</span>Rescue twin</h2>
          <button className="link" disabled={!matches.length} onClick={() => setDialog('twins')}>
            <ArrowLeftRight size={16}/> Change twin
          </button>
        </div>
        {twin ? <TwinDetails twin={twin} gift={unlocked ? gift!.amount : 0}/> :
          <p>{error || (catalog ? 'No profiles for this species.' : 'Searching for a twin…')}</p>}
      </section>
    </div>
    <section className="preview-panel panel">
      <div className="stage">
        <div className="preview-label"><ScanLine size={17}/>Live preview</div>
        <button className="icon-btn expand" aria-label="Enlarge preview" disabled={!design} onClick={() => setDialog('preview')}>
          <Maximize2 size={18}/>
        </button>
        <Doodles/>
        {design && <Preview design={design}/>}
      </div>
      <div className="preview-actions">
        <div className="swatches" role="group" aria-label="Card color">
          {themes.map((theme, i) =>
            <button key={theme.name} aria-label={theme.name} title={theme.name} aria-pressed={color === i}
              style={{ backgroundColor: theme.paper }} onClick={() => setColor(i)}>{color === i && <Check size={16} strokeWidth={3}/>}</button>)}
        </div>
        <button className="primary btn" disabled={!design || state.pending} onClick={() => {
          if (unlocked && design) void exportCard(design)
          else setDialog('checkout')
        }}>
          {unlocked ? <><Download size={18}/> Download HD card</> : <><Heart size={19} fill="currentColor"/> Sponsor & unlock HD</>}
        </button>
      </div>
    </section>
    <div className="privacy">
      <span><ShieldCheck size={16}/>Photo stays on your device</span>
      {photo && <span><Sparkles size={15}/>{photo.engine} · {Math.round(photo.ms)} ms</span>}
      <span><LockKeyhole size={14}/>Simulated payments only</span>
    </div>
    {dialog === 'preview' && design && <Modal title="PawCard preview" close={close} wide><Preview design={design}/></Modal>}
    {dialog === 'twins' && twin && <TwinPicker matches={matches} selected={twin.pet_id} close={close} select={id => { setSelected(id); close() }}/>}
    {dialog === 'checkout' && design && <Checkout design={design} close={close}
      approve={r => setGift({ photo: design.photo, id: design.twin.pet_id, amount: r.receipt.shelter_share_myr })}/>}
  </div>
}
