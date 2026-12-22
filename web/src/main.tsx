import { useEffect, useState } from 'react'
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
  { id: 'studio', label: 'PawCard Studio', icon: Sparkles, Page: Studio,
    sub: 'Turn your pet’s photo into a collectible card and support their rescue twin.' },
  { id: 'rescuer', label: 'Rescuer Widget', icon: PanelsTopLeft, Page: Rescuer,
    sub: 'Estimate adoption delay, plan care costs and improve a sample listing.' },
  { id: 'shield', label: 'Fraud Shield', icon: ShieldCheck, Page: Shield,
    sub: 'Check for reused photos and see how the Worker handles simulated pledges.' },
]
function Impact() {
  const [data, setData] = useState<Metrics>()
  const [error, setError] = useState('')
  useEffect(() => { getMetrics().then(setData).catch(e => setError(e.message)) }, [])
  if (error) return <ErrorText message={error}/>
  return data ? <div className="stack">
    <strong className="big-value">RM {data.total_simulated_myr}</strong>
    <p>Approved simulated pledges, before fees and referral matches.</p>
    <div className="row"><span>High-risk pets funded</span><b>{data.high_risk_pets_funded}</b></div>
    <div className="row"><span>Blocked attempts</span><b>{data.blocked_bot_attempts}</b></div>
    <div className="row"><span>Average client inference</span><b>{data.avg_client_inference_ms} ms</b></div>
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
        <a className="brand" href="#studio"><img src="/paw.svg" alt=""/>PawSpark</a>
        <nav aria-label="Main">
          {tabs.map(({ id, label, icon: Icon }) => <a key={id} href={'#' + id}
            aria-current={tab.id === id ? 'page' : undefined}><Icon size={18} strokeWidth={2.25}/>{label}</a>)}
        </nav>
        <button className="btn secondary impact" onClick={() => setModal('impact')}><ChartNoAxesColumn size={18} strokeWidth={2.6}/>Impact</button>
      </div>
    </header>
    <main className="shell">
      <div className="intro row">
        <div>
          <h1>{tab.label}<svg width="32" height="34" viewBox="0 0 32 34" fill="none" aria-hidden="true">
            <path d="M4 14 9 3M14 19 27 10M16 28 28 30" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round"/>
          </svg></h1>
          <p>{tab.sub}</p>
        </div>
        <button className="link help" onClick={() => setModal('about')}><CircleHelp size={17}/>How it works</button>
      </div>
      {tabs.filter(t => visited.includes(t.id)).map(({ id, Page }) => <div key={id} hidden={tab.id !== id}><Page/></div>)}
    </main>
    {modal && <Modal title={modal === 'impact' ? 'Demo impact' : 'How PawSpark works'} close={() => setModal('')}>
      {modal === 'impact' ? <Impact/> : <div className="stack">
        <h3>Make a PawCard</h3><p>Choose a JPG, PNG or WebP up to 15 MB. Your photo stays on your device. A trained ONNX model runs in your browser using WebGPU or WASM to estimate Pawpularity, check 12 photo traits and suggest a crop. A demo label appears if the model can’t run.</p>
        <h3>Meet a rescue twin</h3><p>Your browser compares your pet’s photo with a local index of portraits. Matches also consider adoption delay risk and remaining care needs. All demo profiles are fictional.</p>
        <h3>For rescuers</h3><p>A trained LightGBM model uses photo and listing details to estimate the chance a pet will still need a home after 100 days. The widget calibrates the estimate and explains key factors locally.</p>
        <h3>Try a sponsorship</h3><p>Simulate a pledge from RM 10 to unlock your HD card. All payments are simulated. No money changes hands.</p>
        <h3>Fraud Shield</h3><p>The shield previews a trained fraud model in your browser. The Worker checks pledge activity using the same model. Duplicate checks send a photo fingerprint and hashed text snippets.</p>
      </div>}
    </Modal>}
  </>
}
createRoot(document.getElementById('root')!).render(
  new URLSearchParams(location.search).get('embed') === 'rescuer' ? <Rescuer embed/> : <App/>
)
