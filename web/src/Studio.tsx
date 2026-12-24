import { useEffect, useState, useRef, useMemo } from 'react'
import { ArrowLeftRight, Cat, Check, ChevronDown, Dog, Download, Heart,
  MapPin, Maximize2, Pencil, Sparkles, LockKeyhole, ShieldCheck, ScanLine } from 'lucide-react'
import { ErrorText, Modal, Portrait, UploadButton, usePhoto } from './components'
import { composition } from './core/vision'
import { rankTwins, petImage, type Match, type Pet } from './core/twins'
import { clamp, currency, percent, states, type Result } from './core/contract'
import { careShare, topTraits, type Tier } from './core/collectible'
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
      <span className="score-label"><Sparkles size={18} fill="#d9ceff"/><span>Pawpularity</span>
        <strong><span>{Math.round(photo.score)}</span><span>/100</span></strong></span>
      <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>Photo insights</span><ChevronDown size={16} className={open ? 'rotate-180' : ''}/>
      </button>
    </div>
    <div className="meter"><div style={{ width: photo.score + '%' }}/></div>
    <div className="contents">{open && <div className="mt-4">
      <p>{warnings.length ? 'Try one clear photo. Keep text and other objects away from your pet’s face.' : weak.length
        ? 'Frame the whole face at eye level and move a little closer.' : 'Keep the eyes in focus and use soft light for a clear portrait.'}</p>
      <div className="flag-grid">{flags.map(name => <div key={name} className={
        photo.flags[name] < .5 ? '' : warnings.includes(name) ? 'warning' : 'positive'
      }><span>{name}</span><b><span>{percent(photo.flags[name])}</span></b></div>)}</div>
      <small><span>{'Model 1 · ConvNeXt-Atto FP16 ONNX (6.74 MiB) · ' + photo.engine + ' · ' + Math.round(photo.ms) + ' ms · $0 server'}</span></small>
    </div>}</div>
  </div>
}

function TwinDetails({ twin, gift = 0 }: { twin: Match; gift?: number }) {
  const raised = twin.care_raised_myr + gift
  const careGap = clamp((twin.care_goal_myr - raised) / Math.max(1, twin.care_goal_myr))
  return <>
    <div className="flex items-center gap-4">
      <div className="avatar"><img src={petImage(twin)} alt={twin.display_name}/><span><Heart size={14} fill="currentColor"/></span></div>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-x-3 items-center mb-1">
          <h3 className="twin-name"><span>{twin.display_name}</span></h3>
          <span className="match">{percent(clamp(twin.similarity)) + ' match'}</span>
        </div>
        <p>{twin.breed_label + ' · ' + twin.age_months + ' months'}</p>
        <p className="flex items-center gap-1 mt-1"><MapPin size={15}/><span>{twin.state_name + ', MY'}</span></p>
      </div>
    </div>
    <div className="match-pills" aria-label="Why AI chose this rescue twin">
      <span className="pill-visual"><span>{'Visual ' + percent(clamp(twin.similarity)) + ' (55%)'}</span></span>
      <span className="pill-risk"><span>{'Wait risk ' + percent(twin.unadopted_risk_p4) + ' (35%)'}</span></span>
      <span className="pill-gap"><span>{'Care gap ' + percent(careGap) + ' (10%)'}</span></span>
    </div>
    <div className="funding">
      <div className="row"><span><b><span>{'RM ' + raised.toLocaleString('en-MY')}</span></b>
        <span>{' of RM ' + twin.care_goal_myr + ' raised'}</span></span>
        <strong><span>{percent(raised / twin.care_goal_myr)}</span></strong></div>
      <div className="meter"><div style={{ width: percent(clamp(raised / twin.care_goal_myr)) }}/></div>
      <small className="mt-2"><span>Model 2 · 3 KB INT8 index · 24 rescues across 12 states</span></small>
    </div>
  </>
}

function TwinPicker({ matches, selected, select, close }: {
  matches: Match[]; selected: string; select: (id: string) => void; close: () => void
}) {
  const [region, setRegion] = useState(0)
  return <Modal title="Choose a rescue twin" close={close}>
    <div className="stack">
      <p>Choose a pet or search by state. These demo pets are fictional. Matches use looks (55%), the chance of a long wait (35%) and care still needed (10%).</p>
      <select aria-label="Filter by state" value={region} onChange={e => setRegion(+e.target.value)}>
        <option value="0">All states</option>
        {states.filter(s => matches.some(p => p.state_id === s.id)).map(s => <option value={s.id} key={s.id}>{s.name}</option>)}
      </select>
      {matches.filter(p => !region || p.state_id === region).map(p =>
        <button key={p.pet_id} aria-pressed={p.pet_id === selected} className="choice" onClick={() => select(p.pet_id)}>
          <img className="rounded-full w-14 h-14 object-cover" src={petImage(p)} alt=""/>
          <div className="flex-1"><b><span>{p.display_name + ' · ' + percent(clamp(p.similarity)) + ' match'}</span></b>
            <p>{p.state_name + ' · ' + percent(p.unadopted_risk_p4) + ' chance of waiting over 100 days'}</p>
            <small><span>{'RM ' + (p.care_goal_myr - p.care_raised_myr) + ' still needed'}</span></small></div><span className="radio"/>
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
  const label = [
    'PawCard for ' + (design.name.trim() || 'Your Pet') + ' with ' + design.twin.display_name,
    design.twin.state_name, 'Pawpularity ' + Math.round(design.photo.score), ...topTraits(design.photo.flags),
    'RM ' + design.tier.amount_myr + ' ' + careShare(design.tier).title, design.receipt ? 'Unlocked HD' : 'Free Preview',
  ].join(', ')
  return <><canvas className="pawcard" aria-label={label}
    ref={canvas}/><ErrorText message={error}/></>
}

export function Studio() {
  const state = usePhoto('/pets/milo.jpg')
  const { photo } = state
  const [name, setName] = useState('Milo')
  const [species, setSpecies] = useState<Pet['species']>('Dog')
  const [smart, setSmart] = useState(true)
  const [heatmap, setHeatmap] = useState(false)
  const [color, setColor] = useState(0)
  const [dialog, setDialog] = useState('')
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')
  const [catalog, setCatalog] = useState<{ index: Int8Array; pets: Pet[] }>()
  const [tier, setTier] = useState(currency.tiers[0])
  const [gifts, setGifts] = useState<{ photo: Photo; id: string; tier: Tier; receipt: Result['receipt'] }[]>([])
  useEffect(() => { setGifts([]) }, [photo])
  const demo = photo && isDemo(photo.engine)
  useEffect(() => {
    if (demo === undefined) return
    let active = true
    setCatalog(undefined)
    setError('')
    loadCatalog(demo).then(data => { if (active) setCatalog(data) })
      .catch(() => { if (active) setError('We couldn’t load the rescue pets. Please refresh the page.') })
    return () => { active = false }
  }, [demo])
  const matches = useMemo(() => photo && catalog ? rankTwins(photo.embedding, catalog.index, catalog.pets, species) : [],
    [photo, catalog, species])
  const twin = matches.find(p => p.pet_id === selected) ?? matches[0]
  const sponsored = gifts.filter(g => g.photo === photo && g.id === twin?.pet_id)
  const receipt = sponsored.find(g => g.tier.id === tier.id)?.receipt
  const shelterTotal = sponsored.reduce((sum, g) => sum + g.receipt.shelter_share_myr, 0)
  const design = useMemo(() => photo && twin ? { photo, twin, name, color, smart, tier, receipt } : null,
    [photo, twin, name, color, smart, tier, receipt])
  const close = () => setDialog('')
  useEffect(() => { setSelected('') }, [photo, species])
  return <>
    <ol className="studio-steps" aria-label="How to make your PawCard">
      <li><span className="step">1</span><span>Upload your pet photo.</span></li>
      <li><span className="step">2</span><span>Meet a Malaysian rescue pet who looks like yours and needs care.</span></li>
      <li><span className="step">3</span><span>Sponsor meals or vaccines from RM 10 to unlock your HD card without a watermark.</span></li>
    </ol>
    <div className="studio grid gap-6">
      <div className="flex flex-col gap-5 min-w-0">
        <section className="panel editor">
          <div className="row panel-heading">
            <h2>Your pet</h2>
            <UploadButton state={state}/>
          </div>
          <ErrorText message={state.error}/>
          <div className="pet-form">
            <Portrait photo={photo} smart={smart} toggle={() => setSmart(!smart)}
              heatmap={heatmap} toggleHeatmap={() => setHeatmap(!heatmap)}/>
            <div className="fields">
              <label><span>Pet name</span><span className="relative block">
                <input value={name} placeholder="My pet" maxLength={20} onChange={e => setName(e.target.value)}/>
                <Pencil className="field-icon" size={16}/>
              </span></label>
              <fieldset><legend>Species</legend>
                <div className="seg">{(['Dog', 'Cat'] as const).map(s =>
                  <button key={s} aria-pressed={s === species} onClick={() => setSpecies(s)}>
                    <span className="contents">{s === 'Dog' ? <Dog size={19}/> : <Cat size={19}/>}</span><span>{s}</span>
                  </button>)}</div>
              </fieldset>
            </div>
          </div>
          <div className="contents">{photo && <Insights photo={photo}/>}</div>
        </section>
        <section className="panel twin-panel">
          <div className="row panel-heading">
            <h2>Rescue twin</h2>
            <button className="link" disabled={!matches.length} onClick={() => setDialog('twins')}>
              <ArrowLeftRight size={16}/><span>Change twin</span>
            </button>
          </div>
          <div>{twin ? <TwinDetails twin={twin} gift={shelterTotal}/> :
            <p>{error || (catalog ? 'No pets found for this species.' : 'Looking for a twin…')}</p>}</div>
        </section>
      </div>
      <section className="preview-panel panel">
        <div className="stage">
          <div className="preview-toolbar">
            <div className="preview-label"><ScanLine size={17}/><span>{receipt ? 'Unlocked HD' : 'Free Preview'}</span></div>
            <div className="swatches" role="group" aria-label="Card color">
              {themes.map((theme, i) =>
                <button key={theme.name} aria-label={theme.name} title={theme.name} aria-pressed={color === i}
                  style={{ backgroundColor: theme.paper }} onClick={() => setColor(i)}>{color === i && <Check size={16} strokeWidth={3}/>}</button>)}
            </div>
            <button className="icon-btn expand" aria-label="Enlarge preview" disabled={!design} onClick={() => setDialog('preview')}>
              <Maximize2 size={18}/>
            </button>
          </div>
          <div className="contents">{design && <Preview design={design}/>}</div>
        </div>
        <div className="preview-actions">
          <div className="tier-switch" role="group" aria-label="Preview a care share">
            {currency.tiers.map(t => <button key={t.id} aria-pressed={t === tier} title={careShare(t).title}
              onClick={() => setTier(t)}><span>{'RM ' + t.amount_myr}</span></button>)}
          </div>
          <button className="primary btn" disabled={!design || state.pending} onClick={() => {
            if (receipt && design) void exportCard(design)
            else setDialog('checkout')
          }}>
            <span className="contents">{receipt ? <Download size={18}/> : <Heart size={19} fill="currentColor"/>}</span>
            <span>{receipt ? 'Download HD card' : 'Sponsor & unlock HD'}</span>
          </button>
        </div>
      </section>
      <div className="privacy">
        <span><ShieldCheck size={16}/><span>Photo stays on your device</span></span>
        <div className="contents">{photo && <span data-engine={photo.engine} data-run-ms={photo.runMs} data-analysis-ms={photo.ms}>
          <Sparkles size={15}/><span>{photo.engine + ' · ' + Math.round(photo.ms) + ' ms'}</span>
        </span>}</div>
        <span><LockKeyhole size={14}/><span>Simulated payments only</span></span>
      </div>
    </div>
    <div className="contents">
      {dialog === 'preview' && design && <Modal title="PawCard preview" close={close} wide><Preview design={design}/></Modal>}
      {dialog === 'twins' && twin && <TwinPicker matches={matches} selected={twin.pet_id} close={close} select={id => { setSelected(id); close() }}/>}
      {dialog === 'checkout' && design && <Checkout design={design} close={close} setTier={setTier}
        approve={r => setGifts(previous => [...previous, { photo: design.photo, id: design.twin.pet_id, tier, receipt: r.receipt }])}/>}
    </div>
  </>
}
