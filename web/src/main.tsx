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

function Impact() {
  const [data, setData] = useState<Metrics>()
  const [error, setError] = useState('')
  useEffect(() => { getMetrics().then(setData).catch(e => setError(e.message)) }, [])
  if (error) return <ErrorText message={error}/>
  return data ? <div className="stack">
    <strong className="big-value"><span>{'RM ' + data.total_simulated_myr}</span></strong>
    <p>Total test pledges before fees and extra referral gifts.</p>
    <div className="row"><span>Sponsored pets likely to wait longer</span><b><span>{data.high_risk_pets_funded}</span></b></div>
    <div className="row"><span>Blocked attempts</span><b><span>{data.blocked_bot_attempts}</span></b></div>
    <div className="row"><span>Average photo check</span><b><span>{data.avg_client_inference_ms + ' ms'}</span></b></div>
  </div> : <p>Loading simulated totals…</p>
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
        <button className="btn secondary impact" onClick={() => setModal('impact')}><ChartNoAxesColumn size={18} strokeWidth={2.6}/><span>Impact</span></button>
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
    <div className="contents">{modal && <Modal title={modal === 'impact' ? 'Demo impact' : 'How PawSpark works'} close={() => setModal('')}>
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
