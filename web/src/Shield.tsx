import { useState } from 'react'
import { Fingerprint, ScanLine, ShieldCheck, Zap } from 'lucide-react'
import { checkPhoto, simulate, telemetry } from './client'
import { currency, fraud, percent, type Duplicate, type Result } from './core/contract'
import { scoreFraud } from './core/shield'
import { ErrorText, Portrait, UploadButton, usePhoto, useModel } from './components'
import { description } from './Rescuer'

export function Shield() {
  const state = usePhoto('/pets/biscuit.jpg')
  const { model, error: modelError } = useModel(fraud)
  const [copy, setCopy] = useState(description)
  const [duplicate, setDuplicate] = useState<Duplicate>()
  const [bot, setBot] = useState(false)
  const [result, setResult] = useState<Result>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sample, setSample] = useState(() => telemetry(10))
  const { photo } = state
  async function run(scan: boolean) {
    if (!photo) return
    setBusy(true)
    setError('')
    try {
      if (scan) {
        const d = await checkPhoto(photo.hash, copy)
        setDuplicate(d)
        setResult(undefined)
        setSample(telemetry(10, d.min_hamming, bot))
      } else {
        setSample(telemetry(10, duplicate?.min_hamming, bot))
        setResult(await simulate('biscuit', currency.tiers[0], currency.payment_methods_simulated[0], photo.ms,
          duplicate?.min_hamming, bot))
      }
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return <div className="two-col">
    <section className="panel stack">
      <div className="row"><h2><Fingerprint/>Photo check</h2>
        <UploadButton state={{ ...state, pending: state.pending || busy, load: async f => {
          setDuplicate(undefined); setResult(undefined); setSample(telemetry(10, 64, bot)); await state.load(f)
        } }}/>
      </div>
      <ErrorText message={state.error}/>
      <div className="pet-form items-center">
        <Portrait photo={photo}/>
        <div><b>64-bit dHash</b><code className="block my-2">{photo?.hash}</code>
          <small>Compare twice to see a repeat. Up to six differing bits counts as a possible duplicate.</small></div>
      </div>
      <label>Listing description<textarea rows={4} value={copy} disabled={busy} onChange={e => setCopy(e.target.value)}/></label>
      <p>Only the photo hash and digests of three-word phrases go to the Worker. A close match is a review signal.</p>
      <button className="btn secondary" disabled={!photo || busy || state.pending} onClick={() => run(true)}>
        <ScanLine size={18}/>Check for duplicates
      </button>
      {duplicate && <div className="note" role="status">
        <b>{duplicate.is_duplicate ? 'Possible duplicate' : 'No close match'}</b>
        <p>Minimum Hamming distance · {duplicate.min_hamming}</p>
        {duplicate.matched_pet_id && <small className="break-all">{duplicate.matched_pet_id}</small>}
      </div>}
      <ErrorText message={error}/>
    </section>
    <section className="panel stack">
      <h2><ShieldCheck/>Behavior check</h2>
      <p>Test a simulated RM 10 pledge using session activity. The Worker also checks request counts and recent photo matches.</p>
      <div className="seg">{[false,true].map(mode => <button key={String(mode)} aria-pressed={bot === mode}
        disabled={busy} onClick={() => { setBot(mode); setResult(undefined); setSample(telemetry(10, duplicate?.min_hamming, mode)) }}>
        {mode && <Zap size={16}/>}{mode ? 'Bot burst' : 'My session'}</button>)}</div>
      <div className="note stack">
        <ErrorText message={modelError}/>
        <div className="row"><span>Browser estimate</span><b>{model ? percent(scoreFraud(sample, model).fraud_score) : '…'}</b></div>
        {Object.entries(sample).map(([name, v]) => <div className="row text-sm" key={name}>
          <span>{name.replaceAll('_',' ')}</span><b>{+v.toFixed(2)}</b>
        </div>)}
      </div>
      <button className="primary btn" disabled={!photo || busy || state.pending} onClick={() => run(false)}>Test pledge with Worker</button>
      {result && <div className="row" role="status"><b className="capitalize">{result.status}</b>
        <b>{percent(result.fraud_score)} fraud score</b></div>}
      <small>{model?.demo && 'Synthetic Model 4 · '}Under 35% approved · 35% to under 70% challenged · 70% or more blocked.</small>
    </section>
  </div>
}
