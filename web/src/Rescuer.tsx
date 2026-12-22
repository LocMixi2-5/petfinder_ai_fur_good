import { useEffect, useState } from 'react'
import { ChevronDown, Clipboard, Code2, Eye, Lightbulb, MapPin, PawPrint, Stethoscope } from 'lucide-react'
import { evaluate, type Listing } from './core/adoption'
import { adoption, states, percent, usd } from './core/contract'
import { ErrorText, Portrait, UploadButton, usePhoto, useModel, Modal } from './components'

export const description = 'Biscuit is a gentle, playful companion who loves walks and quiet evenings. Ready to meet a family in Selangor.'
export const example: Listing = {
  Type: 1, Age: 18, Breed1: 307, Breed2: 0, Gender: 1, Color1: 2, Color2: 0, Color3: 0,
  MaturitySize: 2, FurLength: 2, Vaccinated: 2, Dewormed: 1, Sterilized: 2, Health: 1,
  Quantity: 1, Fee: 0, State: 41326, VideoAmt: 0, PhotoAmt: 1, description,
}

const labels: Record<string,string> = {
  Age: 'Age', medical_unmet_count: 'Pending care', PhotoAmt: 'Photo count', desc_word_count: 'Description length',
  pawpularity_est: 'Pawpularity', eyes_prob: 'Eye visibility', blur_prob: 'Blur', VideoAmt: 'Videos',
}

export function Rescuer({ embed = false }: { embed?: boolean }) {
  const state = usePhoto('/pets/biscuit.jpg')
  const { model, error } = useModel(adoption)
  const [form, setForm] = useState(example)
  const [name, setName] = useState('Biscuit')
  const [preview, setPreview] = useState(false)
  const [code, setCode] = useState(false)
  const [copied, setCopied] = useState(false)
  const snippet = '<script src="' + location.origin + '/widget.js" defer></script>'
  const result = state.photo && model && evaluate(form, state.photo, model)
  const total = result?.itemized_care_goal_myr.reduce((sum, item) => sum + item.amount_myr, 0) ?? 0
  useEffect(() => {
    if (!embed) return
    const observer = new ResizeObserver(() => {
      window.parent.postMessage({ type: 'pawspark-height', height: document.body.offsetHeight }, '*')
    })
    observer.observe(document.body)
    return () => observer.disconnect()
  }, [embed])
  function field(key: Exclude<keyof Listing, 'description'>, label: string, options?: string[], min = 0, max = 10000) {
    const change = (v: number) => setForm(current => key === 'Type'
      ? { ...current, Type: v, Breed1: v === 1 ? 307 : 266, Breed2: 0 }
      : { ...current, [key]: v })
    return <label key={key}>{label}
      {options ? <select value={form[key]} onChange={e => change(+e.target.value)}>
        {options.map((o, i) => <option key={o} value={i + 1}>{o}</option>)}</select>
        : <input type="number" value={form[key]} min={min} max={max} onFocus={e => e.target.select()}
          onChange={e => change(Math.min(max, Math.max(min, Math.trunc(+e.target.value))))}/>}
    </label>
  }
  return <div className={embed ? 'embedded' : ''}>
    <div className="row listing-bar">
      <div><strong>PetFinder.my</strong> <span> / Adoption listing / {name.trim() || 'New pet'}</span><small>Synthetic profile</small></div>
      {!embed && <button className="btn secondary" onClick={() => setCode(true)}><Code2 size={17}/>Embed widget</button>}
    </div>
    <div className="two-col">
      <section className="panel">
        <div className="row mb-5"><h2><PawPrint/>Listing details</h2><UploadButton state={state}/></div>
        <ErrorText message={state.error}/>
        <div className="pet-form mb-5">
          <Portrait photo={state.photo}/>
          <div className="fields">
            {field('Type', 'Species', ['Dog','Cat'])}
            {field('Age', 'Age in months', undefined, 0, 600)}
          </div>
        </div>
        <div className="form-grid">
          <label>Listing name<input maxLength={24} value={name} onChange={e => setName(e.target.value)}/></label>
          {field('Gender','Gender',['Male','Female','Mixed'])}
          <label>Breed<select value={form.Breed1} onChange={e => setForm({ ...form, Breed1: +e.target.value })}>
            <option value={307}>Mixed breed</option><option value={0}>Unspecified</option>
            {form.Type === 1 ? <><option value={109}>Golden Retriever</option><option value={141}>Labrador Retriever</option></>
              : <><option value={266}>Domestic Short Hair</option><option value={285}>Persian</option></>}
          </select></label>
          <label>State<select value={form.State} onChange={e => setForm({ ...form, State: +e.target.value })}>
            {states.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
          {field('Vaccinated','Vaccinated',['Yes','No','Not sure'])}
          {field('Dewormed','Dewormed',['Yes','No','Not sure'])}
          {field('Sterilized','Sterilized',['Yes','No','Not sure'])}
          {field('Health','Health',['Healthy','Minor injury','Serious injury'])}
          {field('PhotoAmt','Photos',undefined,1,30)}
          {field('Fee','Adoption fee (RM)')}
        </div>
        <label className="mt-4">Description<textarea rows={3} maxLength={5000} value={form.description}
          onChange={e => setForm({ ...form, description: e.target.value })}/></label>
        <details><summary>More listing fields <ChevronDown size={16}/></summary>
          <div className="form-grid mt-3">
            {field('Quantity','Pet count',undefined,1,50)}
            {field('MaturitySize','Adult size',['Small','Medium','Large','Extra large'])}
            {field('FurLength','Coat length',['Short','Medium','Long'])}
            {field('VideoAmt','Videos')}
            {field('Breed2','Secondary breed ID')}
            {field('Color1','Primary color ID',undefined,1,7)}
            {field('Color2','Second color ID',undefined,0,7)}
            {field('Color3','Third color ID',undefined,0,7)}
          </div>
        </details>
        <button className="btn secondary w-full mt-5" onClick={() => setPreview(true)}><Eye size={17}/>Preview listing</button>
      </section>
      <ErrorText message={error}/>
      {result && <div className="stack">
        <section className="panel stack">
          <h2>Adoption outlook</h2>
          <p>Probability of remaining unadopted after 100 days</p>
          <div className="row"><strong className="big-value">{percent(result.calibrated_prob_p4)}</strong>
            <span className="badge">{result.risk_tier} RISK</span></div>
          <div className="meter"><div style={{ width: percent(result.calibrated_prob_p4) }}/></div>
          <small>{percent(result.raw_prob_p4)} before isotonic calibration · {model?.demo && 'Synthetic trees · '}{state.photo?.engine}</small>
        </section>
        <section className="panel stack">
          <h2><Stethoscope/>Care budget</h2>
          {result.itemized_care_goal_myr.map(item => <div className="row item" key={item.item}>
            <div><b>{item.item}</b><small>{item.reason}</small></div>
            <div className="text-right shrink-0">RM {item.amount_myr}<small>US$ {usd(item.amount_myr)}</small></div>
          </div>)}
          <div className="row"><h3>Care goal</h3><b>RM {total} · US$ {usd(total)}</b></div>
          <small>Planning estimate for one pet. Food covers 30 days plus up to 90 extra days, weighted by the calibrated risk.</small>
        </section>
        <section className="panel stack"><h2><Lightbulb/>Listing tips</h2>
          {result.top_risk_factors.map(f => <div key={f.feature}>
            <div className="row mb-1"><b>{labels[f.feature] ?? f.feature}</b>
              <b className="violet">{f.contribution > 0 ? '+' : ''}{f.contribution.toFixed(2)}</b></div>
            <p>{f.action_tip}</p>
          </div>)}
          <small>Local contributions in log-odds before calibration. Positive values increase estimated risk. These associations do not establish cause.</small>
        </section>
      </div>}
    </div>
    {preview && <Modal title="PetFinder.my · Demo listing" close={() => setPreview(false)}>
      <div className="stack">
        <Portrait photo={state.photo}/>
        <div className="row"><h2 className="break-all">{name.trim() || 'New pet'}</h2><span className="match shrink-0">For adoption</span></div>
        <div className="flex items-center gap-1"><MapPin size={16}/>{states.find(s => s.id === form.State)?.name}, Malaysia</div>
        <div className="note">{form.Type === 1 ? 'Dog' : 'Cat'} · {form.Age} months · {['Male','Female','Mixed'][form.Gender - 1]} · {form.Fee ? 'RM ' + form.Fee : 'No fee'}</div>
        <p className="whitespace-pre-wrap break-words">{form.description}</p>
        <div className="row"><b>Vaccinated</b>{['Yes','No','Not sure'][form.Vaccinated - 1]}</div>
        <div className="row"><b>Dewormed</b>{['Yes','No','Not sure'][form.Dewormed - 1]}</div>
        <div className="row"><b>Sterilized</b>{['Yes','No','Not sure'][form.Sterilized - 1]}</div>
        <small>Synthetic adoption profile · No listing will be published.</small>
      </div>
    </Modal>}
    {code && <Modal title="Embed rescuer widget" close={() => setCode(false)}>
      <div className="stack"><p>Paste this script in your listing where you want the standalone widget.</p>
        <code className="note break-all">{snippet}</code>
        <button className="primary btn" onClick={async () => {
          try { await navigator.clipboard.writeText(snippet); setCopied(true) } catch { setCopied(false) }
        }}><Clipboard size={16}/>{copied ? 'Copied' : 'Copy embed code'}</button>
        <a className="link" target="_blank" rel="noreferrer" href="/?embed=rescuer">Open standalone widget</a>
      </div>
    </Modal>}
  </div>
}
