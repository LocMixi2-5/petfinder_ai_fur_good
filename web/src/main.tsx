import { Component, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ChartNoAxesColumn, CircleHelp, PanelsTopLeft, ShieldCheck, Sparkles } from 'lucide-react'
import { Studio } from './Studio'
import { Rescuer } from './Rescuer'
import { Shield } from './Shield'
import { ErrorText, Modal } from './components'
import { getMetrics } from './client'
import type { Metrics } from './core/contract'
import './style.css'

const tabs = [
  { id: 'studio', label: 'PawCard Studio', icon: Sparkles, Page: Studio },
  { id: 'rescuer', label: 'Rescuer Widget', icon: PanelsTopLeft, Page: Rescuer },
  { id: 'shield', label: 'Fraud Shield', icon: ShieldCheck, Page: Shield },
]
class ErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <main className="shell">
      <section className="panel stack" role="alert">
        <h1>Let’s try that again</h1>
        <p>PawSpark had trouble showing this page. Try again to reopen this tab. You may need to choose your photo again.</p>
        <button className="primary btn self-start" onClick={() => this.setState({ failed: false })}>
          <span>Try again</span>
        </button>
      </section>
    </main>
  }
}

const deployedModels = [
  { id: 'Model 1 · Vision ONNX', name: 'ConvNeXt-Atto (Multi-Teacher KD)', size: '6.74 MiB', where: 'Browser WASM / WebGPU',
    metric: '18.77 RMSE · 0.890 12-flag AUC · 0.008 FP16 MAE' },
  { id: 'Model 2 · Rescue Twin', name: 'INT8 Cosine + 55/35/10 Ranker', size: '3 KB', where: 'Browser',
    metric: '95.9% Species P@5 · +40.0 pp high-risk lift' },
  { id: 'Model 3 · Adoption Risk', name: '160-Tree LightGBM + TreeSHAP', size: '754 KB', where: 'Browser',
    metric: '0.7646 Nested AUC · 0.4025 QWK · 0.0096 ECE' },
  { id: 'Model 4 · Fraud Shield v2', name: '100-Tree LightGBM + 64-bit dHash', size: '182 KB', where: 'Cloudflare Edge Worker',
    metric: '0.9996 AUC · 0.22% FPR at >=0.70 block' },
]

const convScenarios = [
  { label: 'Conservative (1.5%)', rate: 0.015 },
  { label: 'Base (3.0%)', rate: 0.030 },
  { label: 'Optimistic (4.5%)', rate: 0.045 },
]

function Impact() {
  const [data, setData] = useState<Metrics>()
  const [error, setError] = useState('')
  const [mau, setMau] = useState(1000)
  const [scenario, setScenario] = useState(1)
  useEffect(() => { getMetrics().then(setData).catch(e => setError(e.message)) }, [])
  const conv = convScenarios[scenario]
  const gifts = Math.round(mau * conv.rate)
  const gross = mau * conv.rate * 20.5
  const shelter = gross * 0.90
  const platform = gross * 0.08
  const hostingUsd = (mau / 1000) * 0.15
  const hostingMyr = hostingUsd / 0.225
  const surplus = platform - hostingMyr
  return <div className="stack">
    <div className="note stack">
      <h3>Live demo ledger</h3>
      <ErrorText message={error}/>
      <div className="contents">{data ? <div className="stack">
        <strong className="big-value"><span>{'RM ' + data.total_simulated_myr}</span></strong>
        <p>Total test pledges before fees and extra referral gifts.</p>
        <div className="row"><span>Sponsored pets likely to wait longer</span><b><span>{data.high_risk_pets_funded}</span></b></div>
        <div className="row"><span>Blocked attempts</span><b><span>{data.blocked_bot_attempts}</span></b></div>
        <div className="row"><span>Average photo check</span><b><span>{data.avg_client_inference_ms + ' ms'}</span></b></div>
      </div> : !error && <p>Loading simulated totals…</p>}</div>
    </div>

    <div className="stack">
      <div className="row flex-wrap">
        <h3>4 real AI models deployed</h3>
        <span className="match"><span>7.67 MiB total · $0.00 ML inference</span></span>
      </div>
      <div className="model-grid">
        {deployedModels.map(m => <div key={m.id} className="model-card">
          <div className="row"><b><span>{m.id}</span></b><small><span>{m.size}</span></small></div>
          <p><span>{m.name + ' · ' + m.where}</span></p>
          <small><span>{m.metric}</span></small>
        </div>)}
      </div>
    </div>

    <div className="note stack econ-box">
      <div className="row flex-wrap">
        <h3>Unit economics calculator</h3>
        <small><span>RM 20.50 mean gift · 90% shelter / 8% ops / 2% gateway</span></small>
      </div>
      <label>
        <span>{'Monthly active users: ' + mau.toLocaleString('en-MY')}</span>
        <input type="range" min={1000} max={50000} step={1000} value={mau}
          onChange={e => setMau(+e.target.value)}/>
      </label>
      <div className="seg" role="group" aria-label="Conversion scenario">
        {convScenarios.map((s, i) => <button key={s.label} aria-pressed={scenario === i} onClick={() => setScenario(i)}>
          <span>{s.label}</span>
        </button>)}
      </div>
      <div className="econ-grid">
        <div className="row"><span>Expected gifts / month</span><b><span>{gifts.toLocaleString('en-MY')}</span></b></div>
        <div className="row"><span>Direct to shelters (90%)</span><b className="text-emerald-700"><span>{'RM ' + shelter.toFixed(2)}</span></b></div>
        <div className="row"><span>ML inference cost</span><b className="text-emerald-700"><span>$0.00</span></b></div>
        <div className="row"><span>Scaled Cloudflare hosting</span><b><span>{'US$ ' + hostingUsd.toFixed(2) + ' (~RM ' + hostingMyr.toFixed(2) + ')'}</span></b></div>
        <div className="row"><span>PetFinder net surplus (after hosting)</span><b className="violet"><span>{'RM ' + surplus.toFixed(2)}</span></b></div>
      </div>
    </div>
  </div>
}

function App() {
  const active = () => tabs.find(t => location.hash === '#' + t.id) ?? tabs[0]
  const [tab, setTab] = useState(active)
  const [visited, setVisited] = useState([tab.id])
  const [modal, setModal] = useState('')
  useEffect(() => {
    const update = () => {
      const current = active()
      setTab(current)
      setVisited(ids => ids.includes(current.id) ? ids : [...ids, current.id])
      document.title = 'PawSpark · ' + current.label
      window.scrollTo(0, 0)
    }
    update()
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return <>
    <header>
      <div className="shell topbar">
        <a className="brand" href="#studio"><img src="/paw.svg" alt=""/><span>PawSpark</span></a>
        <nav aria-label="Main">
          {tabs.map(({ id, label, icon: Icon }) => <a key={id} href={'#' + id}
            aria-current={tab.id === id ? 'page' : undefined}><Icon size={18} strokeWidth={2.25}/><span>{label}</span></a>)}
        </nav>
        <button className="btn secondary impact" onClick={() => setModal('impact')}><ChartNoAxesColumn size={18} strokeWidth={2.6}/><span>Impact &amp; AI</span></button>
      </div>
    </header>
    <main className="shell">
      <div className="intro row">
        <div>
          <h1><span>{tab.label}</span><svg width="32" height="34" viewBox="0 0 32 34" fill="none" aria-hidden="true">
            <path d="M4 14 9 3M14 19 27 10M16 28 28 30" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round"/>
          </svg></h1>
        </div>
        <button className="link help" onClick={() => setModal('about')}><CircleHelp size={17}/><span>How it works</span></button>
      </div>
      {tabs.filter(t => visited.includes(t.id)).map(({ id, Page }) => <div key={id} hidden={tab.id !== id}><Page/></div>)}
    </main>
    <div className="contents">{modal && <Modal title={modal === 'impact' ? 'Impact, 4 AI Models & $0 Economics' : 'How PawSpark works'} wide={modal === 'impact'} close={() => setModal('')}>
      {modal === 'impact' ? <Impact/> : <div className="stack">
        <h3>Make a PawCard</h3>
        <p>Choose a JPG, PNG or WebP up to 15 MB. Your photo stays on your device. AI checks 12 photo details, suggests a crop and gives your photo a Pawpularity score out of 100.</p>
        <h3>Meet a rescue twin</h3>
        <p>We look for a pet like yours in Malaysia. We also give priority to pets who may wait longer for a home or need more help. All demo profiles are fictional.</p>
        <h3>Unlock your HD card</h3>
        <p>Choose meals or health care from RM 10. All payments are simulated. No money changes hands.</p>
        <h3>Help a pet find a home</h3>
        <p>Shelter staff can check a draft listing, plan care costs and get tips before posting.</p>
        <h3>Check for scams</h3>
        <p>Fraud Shield checks for copied photos and bot activity. It sends a short photo code and codes for groups of words to check for copies. Checkout sends activity counts.</p>
        <details>
          <summary><span>How the AI works</span></summary>
          <p className="mt-2">A trained ONNX model checks photos in your browser using WebGPU or WASM. A demo label appears if it can’t run.</p>
          <p className="mt-2">A trained LightGBM model estimates the chance of waiting over 100 days. Another checks for fraud in your browser and on the server.</p>
        </details>
      </div>}
    </Modal>}</div>
  </>
}
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    {new URLSearchParams(location.search).get('embed') === 'rescuer' ? <Rescuer embed/> : <App/>}
  </ErrorBoundary>
)
