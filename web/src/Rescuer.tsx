import { useEffect, useState } from 'react'
import { ChevronDown, Clipboard, Code2, Eye, Lightbulb, MapPin, PawPrint, Stethoscope } from 'lucide-react'
import { evaluate, type Listing } from './core/adoption'
import { isDemo } from './photos'
import { adoption, states, percent, usd } from './core/contract'
import { ErrorText, Portrait, UploadButton, usePhoto, useModel, Modal } from './components'

export const description = 'Biscuit is a gentle, playful companion who loves walks and quiet evenings. Ready to meet a family in Selangor.'
export const example: Listing = {
  Type: 1, Age: 18, Breed1: 307, Breed2: 0, Gender: 1, Color1: 2, Color2: 0, Color3: 0,
  MaturitySize: 2, FurLength: 2, Vaccinated: 2, Dewormed: 1, Sterilized: 2, Health: 1,
  Quantity: 1, Fee: 0, State: 41326, VideoAmt: 0, PhotoAmt: 1, description,
}

const careAnswers = ['Yes', 'No', 'Not sure']
const breeds = {
  dog: [{ id: 109, name: 'Golden Retriever' }, { id: 141, name: 'Labrador Retriever' }],
  cat: [{ id: 266, name: 'Domestic Short Hair' }, { id: 285, name: 'Persian' }],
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
    return <label key={key}><span>{label}</span>
      {options ? <select value={form[key]} onChange={e => change(+e.target.value)}>
        {options.map((o, i) => <option key={o} value={i + 1}>{o}</option>)}</select>
        : <input type="number" value={form[key]} min={min} max={max} onFocus={e => e.target.select()}
          onChange={e => change(Math.min(max, Math.max(min, Math.trunc(+e.target.value))))}/>}
    </label>
  }
  return <div className={embed ? 'embedded' : ''}>
    <p className="tab-intro">For shelter staff: test any draft listing before posting. AI checks if this pet may wait more than 100 days for a home, estimates care costs and gives 3 simple tips.</p>
    <div className="row listing-bar">
      <div><strong>PetFinder.my</strong><span>{' / Adoption listing / ' + (name.trim() || 'New pet')}</span><small>Demo profile</small></div>
      <div className="contents">{!embed && <button className="btn secondary" onClick={() => setCode(true)}>
        <Code2 size={17}/><span>For developers: Embed code</span>
      </button>}</div>
    </div>
    <div className="two-col">
      <section className="panel">
        <div className="row mb-5 flex-wrap"><h2><PawPrint/><span>Listing details</span></h2><UploadButton state={state}/></div>
        <ErrorText message={state.error}/>
        <div className="pet-form mb-5">
          <Portrait photo={state.photo}/>
          <div className="fields">
            {field('Type', 'Species', ['Dog','Cat'])}
            {field('Age', 'Age in months', undefined, 0, 600)}
          </div>
        </div>
        <div className="form-grid">
          <label><span>Listing name</span><input maxLength={24} value={name} onChange={e => setName(e.target.value)}/></label>
          {field('Gender','Gender',['Male','Female','Mixed'])}
          <label><span>Breed</span><select value={form.Breed1} onChange={e => setForm({ ...form, Breed1: +e.target.value })}>
            <option value={307}>Mixed breed</option><option value={0}>Unspecified</option>
            {(form.Type === 1 ? breeds.dog : breeds.cat).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select></label>
          <label><span>State</span><select value={form.State} onChange={e => setForm({ ...form, State: +e.target.value })}>
            {states.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
          {field('Vaccinated','Vaccinated',careAnswers)}
          {field('Dewormed','Dewormed',careAnswers)}
          {field('Sterilized','Sterilized',careAnswers)}
          {field('Health','Health',['Healthy','Minor injury','Serious injury'])}
          {field('PhotoAmt','Photos',undefined,1,30)}
          {field('Fee','Adoption fee (RM)')}
        </div>
        <label className="mt-4"><span>Description</span><textarea rows={3} maxLength={5000} value={form.description}
          onChange={e => setForm({ ...form, description: e.target.value })}/></label>
        <details><summary><span>More listing fields</span><ChevronDown size={16}/></summary>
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
        <button className="btn secondary w-full mt-5" onClick={() => setPreview(true)}>
          <Eye size={17}/><span>Preview demo card (not published)</span>
        </button>
      </section>
      <div className="stack">
        <ErrorText message={error}/>
        {result && <div className="stack">
          <section className="panel stack">
            <h2>Adoption outlook</h2>
            <p>What is the chance this pet will still need a home after 100 days?</p>
            <div className="row"><strong className="big-value"><span>{percent(result.calibrated_prob_p4)}</span></strong>
              <span className="badge">{result.risk_tier + ' RISK'}</span></div>
            <div className="meter"><div style={{ width: percent(result.calibrated_prob_p4) }}/></div>
            <small>This is an estimate. Try editing the listing to see how it changes.</small>
            <small><span>Model 3 · 160-tree LightGBM + Isotonic + exact TreeSHAP (in browser)</span></small>
            <div className="contents">{(model?.demo || (state.photo && isDemo(state.photo.engine))) &&
              <small>Demo mode is active.</small>}</div>
          </section>
          <section className="panel stack">
            <h2><Stethoscope/><span>Care budget</span></h2>
            {result.itemized_care_goal_myr.map(item => <div className="row item" key={item.item}>
              <div><b><span>{item.item}</span></b><small><span>{item.reason}</span></small></div>
              <div className="text-right shrink-0"><span>{'RM ' + item.amount_myr}</span>
                <small><span>{'US$ ' + usd(item.amount_myr)}</span></small></div>
            </div>)}
            <div className="row"><h3>Care goal</h3><b><span>{'RM ' + total + ' · US$ ' + usd(total)}</span></b></div>
            <small>These costs are for one pet. We include more food if the pet may wait longer.</small>
          </section>
          <section className="panel stack">
            <h2><Lightbulb/><span>Listing tips</span></h2>
            <ol className="tips stack">
              {result.top_risk_factors.map(f => <li key={f.feature}><p>{f.action_tip}</p></li>)}
            </ol>
            <details>
              <summary><span>How the AI scored this draft</span><ChevronDown size={16}/></summary>
              <div className="stack mt-3">
                <small><span>{percent(result.raw_prob_p4) + ' before isotonic calibration · ' + state.photo?.engine}</span></small>
                <p>Positive numbers raise the estimated risk. The scores cannot tell us what caused a long wait.</p>
                {result.top_risk_factors.map(f => <div key={f.feature} className="row">
                  <code translate="no"><span>{f.feature}</span></code>
                  <b className="violet"><span>{(f.contribution > 0 ? '+' : '') + f.contribution.toFixed(2)}</span></b>
                </div>)}
                <small>Values are in log-odds before calibration.</small>
              </div>
            </details>
          </section>
        </div>}
      </div>
    </div>
    <div className="contents">
      {preview && <Modal title="PetFinder.my · Demo listing" close={() => setPreview(false)}>
        <div className="stack">
          <Portrait photo={state.photo}/>
          <div className="row"><h2 className="break-all"><span>{name.trim() || 'New pet'}</span></h2><span className="match shrink-0">For adoption</span></div>
          <div className="flex items-center gap-1"><MapPin size={16}/><span>{states.find(s => s.id === form.State)?.name + ', Malaysia'}</span></div>
          <p className="note">{[form.Type === 1 ? 'Dog' : 'Cat', form.Age + ' months', ['Male','Female','Mixed'][form.Gender - 1],
            form.Fee ? 'RM ' + form.Fee : 'No fee'].join(' · ')}</p>
          <p className="whitespace-pre-wrap break-words">{form.description}</p>
          <div className="row"><b>Vaccinated</b><span>{careAnswers[form.Vaccinated - 1]}</span></div>
          <div className="row"><b>Dewormed</b><span>{careAnswers[form.Dewormed - 1]}</span></div>
          <div className="row"><b>Sterilized</b><span>{careAnswers[form.Sterilized - 1]}</span></div>
          <small>This is a preview. Nothing will be published.</small>
        </div>
      </Modal>}
      {code && <Modal title="For developers: Embed code" close={() => setCode(false)}>
        <div className="stack">
          <p>PetFinder.my developers paste this one line into their website to add this helper box automatically.</p>
          <code className="note break-all" translate="no"><span>{snippet}</span></code>
          <button className="primary btn" onClick={async () => {
            try { await navigator.clipboard.writeText(snippet); setCopied(true) } catch { setCopied(false) }
          }}><Clipboard size={16}/><span>{copied ? 'Copied' : 'Copy embed code'}</span></button>
          <a className="link" target="_blank" rel="noreferrer" href="/?embed=rescuer">Open the helper on its own</a>
        </div>
      </Modal>}
    </div>
  </div>
}
