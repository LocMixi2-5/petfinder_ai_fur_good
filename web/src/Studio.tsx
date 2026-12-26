import { useEffect, useState, useRef, useMemo } from 'react'
import { ArrowLeftRight, Cat, Check, ChevronDown, Dog, Download, Heart,
  MapPin, Maximize2, Pencil, Sparkles, LockKeyhole, ShieldCheck, ScanLine } from 'lucide-react'
import { Detection, ErrorText, Modal, Portrait, UploadButton, usePhoto } from './components'
import { composition } from './core/vision'
import { rankTwins, petImage, type Match, type Pet } from './core/twins'
import { clamp, currency, percent, states, type Result } from './core/contract'
import { topTraits, type Tier } from './core/collectible'
import { type Design, drawCard, themes, exportCard } from './card'
import { Checkout } from './Checkout'
import type { Photo } from './photos'
import { useCare } from './Board'
import { useLanguage, rm } from './language'
import { milestoneState } from './core/mmas'

function Insights({ photo }: { photo: Photo }) {
  const [open, setOpen] = useState(false)
  const { lang, t } = useLanguage()
  const flags = composition.flag_names
  const ms = ['Fokus subjek','Mata','Muka','Dekat','Aksi','Aksesori','Kumpulan','Kolaj','Manusia','Terlindung','Teks','Kabur']
  const warnings = composition.warning_flags.filter(f => photo.flags[f] >= .5)
  return <div className="insights">
    <div className="row">
      <span className="score-label"><Sparkles size={18} fill="#d9ceff"/><span>Pawpularity</span>
        <strong><span>{Math.round(photo.score)}</span><span>/100</span></strong></span>
      <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{t('Photo insights','Analisis foto')}</span><ChevronDown size={16} className={open ? 'rotate-180' : ''}/>
      </button>
    </div>
    <div className="meter"><div style={{ width: photo.score + '%' }}/></div>
    <div className="contents">{open && <div className="mt-4">
      <p><span>{warnings.length ? t('Keep text and other objects away from your pet’s face.', 'Pastikan muka haiwan tidak terlindung oleh teks atau objek.')
        : t('Keep the eyes in focus and use soft light.', 'Fokus pada mata dan gunakan cahaya lembut.')}</span></p>
      <div className="flag-grid">{flags.map((name,i) => <div key={name} className={
        photo.flags[name] < .5 ? '' : warnings.includes(name) ? 'warning' : 'positive'
      }><span>{lang === 'ms' ? ms[i] : name}</span><b><span>{percent(photo.flags[name])}</span></b></div>)}</div>
      <small><span>{'Model 1 · ConvNeXt-Atto FP16 ONNX (6.74 MiB) · ' + photo.engine + ' · ' + Math.round(photo.ms) + t(' ms · $0 server',' ms · $0 pelayan')}</span></small>
    </div>}</div>
  </div>
}

function TwinDetails({ twin }: { twin: Match }) {
  const { t, milestone } = useLanguage()
  const ms = milestoneState(twin.milestones, twin.care_raised_myr)
  return <>
    <div className="flex items-center gap-4">
      <div className="avatar"><img src={petImage(twin)} alt={twin.display_name}/><span><Heart size={14} fill="currentColor"/></span></div>
      <div className="min-w-0">
        <h3 className="twin-name"><span>{twin.display_name}</span></h3>
        <p><span>{twin.age_months + t(' months',' bulan')}</span></p>
        <p className="flex items-center gap-1 mt-1"><MapPin size={15}/><span>{twin.state_name + ', MY'}</span></p>
      </div>
    </div>
    <div className="match-pills">
      <span className="pill-visual">{t('Visual similarity ','Persamaan visual ') + percent(clamp(twin.similarity))}</span>
      <span className="pill-risk">{t('Long wait risk ','Risiko menunggu lama ') + percent(twin.unadopted_risk_p4)}</span>
      <span className="pill-gap">{'MMAS ' + twin.rank.toFixed(3)}</span>
    </div>
    <div className="funding">
      <div className="row"><b><span>{milestone(ms.active_milestone.id)}</span></b>
        <strong><span>{rm(ms.active_remaining_myr) + t(' left',' lagi')}</span></strong></div>
      <div className="meter"><div style={{ width: percent(ms.active_progress) }}/></div>
      <small className="mt-2"><span>{t('48 rescues · 15 states · Live MMAS + visual similarity × 0.18',
        '48 haiwan · 15 negeri · MMAS semasa + persamaan visual × 0.18')}</span></small>
    </div>
  </>
}

function TwinPicker({ matches, selected, select, close }: {
  matches: Match[]; selected: string; select: (id: string) => void; close: () => void
}) {
  const { t } = useLanguage()
  const [region, setRegion] = useState(0)
  return <Modal title={t('Choose a rescue twin','Pilih haiwan padanan')} close={close}>
    <div className="stack">
      <p><span>{t('We rank pets by care needs and visual similarity.', 'Kedudukan mengikut keperluan penjagaan dan persamaan visual.')}</span></p>
      <select aria-label={t('Filter by state','Tapis mengikut negeri')} value={region} onChange={e => setRegion(+e.target.value)}>
        <option value="0">{t('All states','Semua negeri')}</option>
        {states.filter(s => matches.some(p => p.state_id === s.id)).map(s => <option value={s.id} key={s.id}>{s.name}</option>)}
      </select>
      {matches.filter(p => !region || p.state_id === region).map(p =>
        <button key={p.pet_id} aria-pressed={p.pet_id === selected} className="choice" onClick={() => select(p.pet_id)}>
          <img className="rounded-full w-14 h-14 object-cover" src={petImage(p)} alt=""/>
          <div className="flex-1"><b><span>{p.display_name + ' · ' + percent(clamp(p.similarity)) + t(' match',' sepadan')}</span></b>
            <p>{p.state_name + ' · ' + percent(p.unadopted_risk_p4) + t(' chance of waiting over 100 days',' kemungkinan menunggu lebih 100 hari')}</p>
            <small><span>{'RM ' + (p.care_goal_myr - p.care_raised_myr) + t(' still needed',' lagi diperlukan')}</span></small></div><span className="radio"/>
        </button>)}
    </div>
  </Modal>
}

function Preview({ design }: { design: Design }) {
  const { t, lang } = useLanguage()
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
    t('Certificate for ','Sijil untuk ') + (design.name.trim() || t('Your pet','Haiwan anda')) + t(' with ',' bersama ') + design.twin.display_name,
    design.twin.state_name, 'Pawpularity ' + Math.round(design.photo.score), ...topTraits(design.photo.flags,lang),
    rm(design.tier.amount_myr) + ' ' + (lang === 'ms' ? design.tier.label_ms : design.tier.label),
    design.receipt ? t('Unlocked HD','HD dibuka') : t('Free Preview','Pratonton percuma'),
  ].join(', ')
  return <><canvas className="pawcard" aria-label={label}
    ref={canvas}/><ErrorText message={error}/></>
}

export function Studio() {
  const { t, lang, speciesName } = useLanguage()
  const { catalog, ledger, approved, error } = useCare()
  const state = usePhoto('/pets/milo.jpg')
  const { photo } = state
  const [name, setName] = useState('Milo')
  const [override, setOverride] = useState<Pet['species']>()
  const species = override ?? photo?.species
  const [smart, setSmart] = useState(true)
  const [heatmap, setHeatmap] = useState(false)
  const [color, setColor] = useState(0)
  const [dialog, setDialog] = useState('')
  const [selected, setSelected] = useState('')
  const [tier, setTier] = useState(currency.tiers[0])
  const [gifts, setGifts] = useState<{ pet: Match; tier: Tier; receipt: Result }[]>([])
  useEffect(() => { setGifts([]); setOverride(undefined); setSelected('') }, [photo])
  const matches = useMemo(() => photo && species && catalog && ledger ? rankTwins(photo.embedding, catalog.index,
    catalog.pets.map(p => ({ ...p, care_raised_myr: p.care_raised_myr + ledger.pet_raised_myr[p.pet_id] })),
    species, 0, tier.amount_myr * .9) : [], [photo, catalog, ledger, species, tier])
  const gift = gifts.find(g => g.pet.pet_id === selected && g.tier === tier)
  const twin = matches.find(p => p.pet_id === selected) ?? gift?.pet ?? matches[0]
  const receipt = gift?.receipt
  const design = useMemo(() => photo && twin ? { photo, twin, name, color, smart, tier, receipt, lang } : null,
    [photo, twin, name, color, smart, tier, receipt, lang])
  const close = () => setDialog('')
  return <>
    <ol className="studio-steps">
      {[t('Upload your pet photo.','Muat naik foto haiwan anda.'), t('Meet a Malaysian rescue pet with a similar look.','Temui haiwan di Malaysia yang mirip haiwan anda.'),
        t('Sponsor care from RM 10 to unlock your HD certificate.','Taja penjagaan daripada RM 10 untuk mendapatkan sijil HD.')].map((step,i) =>
        <li key={i}><span className="step">{i+1}</span><span>{step}</span></li>)}
    </ol>
    <ErrorText message={error}/>
    <div className="studio grid gap-6">
      <div className="flex flex-col gap-5 min-w-0">
        <section className="panel editor">
          <div className="row panel-heading">
            <h2>{t('Your pet','Haiwan anda')}</h2>
            <UploadButton state={state}/>
          </div>
          <ErrorText message={state.error}/>
          <Detection state={state}/>
          <div className="pet-form">
            <Portrait photo={photo} smart={smart} toggle={() => setSmart(!smart)}
              heatmap={heatmap} toggleHeatmap={() => setHeatmap(!heatmap)}/>
            <div className="fields">
              <label><span>{t('Pet name','Nama haiwan')}</span><span className="relative block">
                <input value={name} placeholder={t('My pet','Haiwan saya')} maxLength={20} onChange={e => setName(e.target.value)}/>
                <Pencil className="field-icon" size={16}/>
              </span></label>
              <fieldset><legend>{t('Species','Spesies')}</legend>
                <div className="seg">{(['Dog', 'Cat'] as const).map(s =>
                  <button key={s} aria-pressed={s === species} disabled={!photo} onClick={() => { setOverride(s); setSelected('') }}>
                    <span className="contents">{s === 'Dog' ? <Dog size={19}/> : <Cat size={19}/>}</span><span>{speciesName(s)}</span>
                  </button>)}</div>
              </fieldset>
            </div>
          </div>
          <div className="contents">{photo && <Insights photo={photo}/>}</div>
        </section>
        <section className="panel twin-panel">
          <div className="row panel-heading">
            <h2>{t('Rescue twin','Haiwan padanan')}</h2>
            <button className="link" disabled={!matches.length} onClick={() => setDialog('twins')}>
              <ArrowLeftRight size={16}/><span>{t('Change twin','Tukar padanan')}</span>
            </button>
          </div>
          <div>{twin ? <TwinDetails twin={twin}/> :
            <p><span>{!photo ? t('Choose a pet photo first.','Pilih foto haiwan dahulu.') : t('No open goals found.','Tiada sasaran terbuka.')}</span></p>}</div>
        </section>
      </div>
      <section className="preview-panel panel">
        <div className="stage">
          <div className="preview-toolbar">
            <div className="preview-label"><ScanLine size={17}/><span>{receipt ? t('Unlocked HD','HD dibuka') : t('Free Preview','Pratonton percuma')}</span></div>
            <div className="swatches" role="group" aria-label={t('Card color','Warna sijil')}>
              {themes.map((theme, i) =>
                <button key={theme.name} aria-label={t(theme.name,['Kapas','Mawar','Ungu','Lagun','Biru'][i])} title={t(theme.name,['Kapas','Mawar','Ungu','Lagun','Biru'][i])} aria-pressed={color === i}
                  style={{ backgroundColor: theme.paper }} onClick={() => setColor(i)}>{color === i && <Check size={16} strokeWidth={3}/>}</button>)}
            </div>
            <button className="icon-btn expand" aria-label={t('Enlarge preview','Besarkan pratonton')} disabled={!design} onClick={() => setDialog('preview')}>
              <Maximize2 size={18}/>
            </button>
          </div>
          <div className="contents">{design ? <Preview design={design}/> : <p><span>{t('Your certificate preview will appear here.','Pratonton sijil anda akan dipaparkan di sini.')}</span></p>}</div>
        </div>
        <div className="preview-actions">
          <div className="tier-switch" role="group" aria-label={t('Preview a care share','Pratonton sumbangan')}>
            {currency.tiers.map(t => <button key={t.id} aria-pressed={t === tier} title={lang === 'ms' ? t.label_ms : t.label}
              onClick={() => setTier(t)}><span>{'RM ' + t.amount_myr}</span></button>)}
          </div>
          <button className="primary btn" disabled={!design || state.pending} onClick={() => {
            if (receipt && design) void exportCard(design)
            else if (twin) { setSelected(twin.pet_id); setDialog('checkout') }
          }}>
            <span className="contents">{receipt ? <Download size={18}/> : <Heart size={19} fill="currentColor"/>}</span>
            <span>{receipt ? t('Download HD certificate','Muat turun sijil HD') : t('Sponsor & unlock HD','Taja dan buka HD')}</span>
          </button>
        </div>
      </section>
      <div className="privacy">
        <span><ShieldCheck size={16}/><span>{t('Photo stays on your device','Foto kekal pada peranti anda')}</span></span>
        <div className="contents">{photo && <span data-engine={photo.engine} data-run-ms={photo.runMs} data-species={photo.species} data-analysis-ms={photo.ms}>
          <Sparkles size={15}/><span>{photo.engine + ' · M0 ' + photo.gate.runMs.toFixed(1) + ' ms · M1 ' + photo.runMs.toFixed(1) + ' ms'}</span>
        </span>}</div>
        <span><LockKeyhole size={14}/><span>{t('Simulated payments only','Simulasi bayaran sahaja')}</span></span>
      </div>
    </div>
    <div className="contents">
      {dialog === 'preview' && design && <Modal title={t('Certificate preview','Pratonton sijil')} close={close} wide><Preview design={design}/></Modal>}
      {dialog === 'twins' && twin && <TwinPicker matches={matches} selected={twin.pet_id} close={close} select={id => { setSelected(id); close() }}/>}
      {dialog === 'checkout' && design && ledger && catalog &&
        <Checkout design={design} pet={catalog.pets.find(p => p.pet_id === twin.pet_id)!} tier={tier}
          ledger={ledger} close={close} setTier={setTier}
          approve={result => { setGifts(previous => [{ pet: twin, tier, receipt: result }, ...previous]); approved(result) }}/>}
    </div>
  </>
}
