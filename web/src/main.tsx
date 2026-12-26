import { Component, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ChartNoAxesColumn, CircleHelp, Heart, Landmark, PanelsTopLeft, ShieldCheck, Sparkles } from 'lucide-react'
import { Studio } from './Studio'
import { Rescuer } from './Rescuer'
import { Shield } from './Shield'
import { Board, CareProvider } from './Board'
import { CSR } from './CSR'
import { ErrorText, Modal } from './components'
import { LanguageProvider, LanguageSwitch, rm, useLanguage } from './language'
import { getMetrics } from './client'
import type { Metrics } from './core/contract'
import './style.css'
import './board.css'

const tabs = [
  { id: 'board', label: 'Care Board', ms: 'Papan Penjagaan', icon: Heart, Page: Board },
  { id: 'studio', label: 'Dedication Studio', ms: 'Studio Dedikasi', icon: Sparkles, Page: Studio },
  { id: 'csr', label: 'CSR Desk', ms: 'Meja CSR', icon: Landmark, Page: CSR },
  { id: 'rescuer', label: 'Rescuer Widget', ms: 'Widget Penyelamat', icon: PanelsTopLeft, Page: Rescuer },
  { id: 'shield', label: 'Fraud Shield', ms: 'Perisai Penipuan', icon: ShieldCheck, Page: Shield },
]

class ErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    const ms = document.documentElement.lang === 'ms'
    return <main className="shell">
      <section className="panel stack" role="alert">
        <h1><span>{ms ? 'Mari cuba lagi' : 'Let’s try that again'}</span></h1>
        <p><span>{ms ? 'TajaEkor tidak dapat memaparkan halaman. Anda mungkin perlu memilih foto sekali lagi.' :
          'TajaEkor had trouble showing this page. You may need to choose your photo again.'}</span></p>
        <button className="primary btn self-start" onClick={() => this.setState({ failed: false })}>
          <span>{ms ? 'Cuba lagi' : 'Try again'}</span>
        </button>
      </section>
    </main>
  }
}

function Impact() {
  const { t } = useLanguage()
  const [data, setData] = useState<Metrics>()
  const [error, setError] = useState('')
  const [mau, setMau] = useState(1000)
  const [rate, setRate] = useState(3)
  useEffect(() => { getMetrics().then(setData).catch(e => setError(e.message)) }, [])
  const gifts = Math.round(mau * rate / 100)
  const hostingUsd = mau * .00015
  const gross = gifts * 20.5
  const models = [
    ['EdgeNeXt XX-Small · ONNX',t('Dog, cat or other','Anjing, kucing atau lain-lain')],
    ['ConvNeXt-Atto · ONNX',t('Photo quality & 7×7 attention','Kualiti foto dan fokus 7×7')],
    ['INT8 · MMAS',t('48 rescues in 15 states','48 haiwan di 15 negeri')],
    ['LightGBM · TreeSHAP',t('Adoption risk','Risiko menunggu keluarga')],
    ['LightGBM · dHash',t('Fraud Shield','Perisai Penipuan')],
  ]
  return <div className="stack">
    <div className="note stack">
      <h3><span>{t('Live demo ledger','Lejar demo semasa')}</span></h3>
      <ErrorText message={error}/>
      <div>{data && <div className="stack">
        <strong className="big-value"><span>{rm(data.total_simulated_myr)}</span></strong>
        {[
          [t('New milestones completed','Sasaran baharu tercapai'),data.completed_milestones_total],
          [t('CSR allocated','Agihan CSR'),rm(data.csr_allocated_myr)],
          [t('Match pool remaining','Baki dana padanan'),rm(data.csr_pool_remaining_myr)],
          [t('High-risk pets funded','Haiwan berisiko tinggi dibantu'),data.high_risk_pets_funded],
          [t('Blocked attempts','Percubaan disekat'),data.blocked_bot_attempts],
          [t('Average photo check','Purata masa semakan foto'),data.avg_client_inference_ms + ' ms'],
        ].map(([label,value]) => <div key={label} className="row"><span>{label}</span><b><span>{value}</span></b></div>)}
      </div>}</div>
    </div>
    <div className="model-grid">{models.map(([model, purpose],i) => <div key={model} className="model-card">
      <b><span>{'M' + i + ' · ' + model}</span></b><p><span>{purpose}</span></p>
    </div>)}</div>
    <div className="note stack econ-box">
      <h3><span>{t('Unit economics calculator','Kalkulator kos dan hasil')}</span></h3>
      <small><span>{t('Assumed average gift RM 20.50 · 90% care / 8% operations / 2% gateway',
        'Anggaran purata sumbangan RM 20.50 · 90% penjagaan / 8% operasi / 2% fi')}</span></small>
      <label><span>{t('Monthly active users · ','Pengguna aktif bulanan · ') + mau.toLocaleString('en-MY')}</span>
        <input type="range" min={1000} max={50000} step={1000} value={mau} onChange={e => setMau(+e.target.value)}/></label>
      <div className="seg">{[1.5,3,4.5].map(v => <button key={v} aria-pressed={rate === v} onClick={() => setRate(v)}>
        <span>{v + t('% give','% menderma')}</span></button>)}</div>
      {[[t('Gifts per month','Sumbangan bulanan'),gifts],[t('Shelter care','Penjagaan'),rm(gross*.9)],
        [t('ML inference cost','Kos inferens ML'),'US$ 0.00'],['Cloudflare','US$ ' + hostingUsd.toFixed(2)],
        [t('Platform after hosting','Baki platform selepas kos pengehosan'),rm(gross*.08 - hostingUsd/.225)]].map(([label,value]) =>
        <div className="row" key={label}><span>{label}</span><b><span>{value}</span></b></div>)}
    </div>
  </div>
}

function App() {
  const { t } = useLanguage()
  const active = () => tabs.find(tab => location.hash === '#' + tab.id) ?? tabs[0]
  const [tab, setTab] = useState(active)
  const [visited, setVisited] = useState([tab.id])
  const [modal, setModal] = useState('')
  const title = tab.id === 'studio' ? t('Pet Dedication Studio','Studio Dedikasi Haiwan') :
    tab.id === 'csr' ? t('CSR Matching Desk (B2B)','Meja Padanan CSR (B2B)') : t(tab.label,tab.ms)
  useEffect(() => { document.title = 'TajaEkor · ' + title }, [title])
  useEffect(() => {
    const update = () => {
      const current = active()
      setTab(current)
      setVisited(ids => ids.includes(current.id) ? ids : [...ids, current.id])
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return <>
    <header>
      <div className="shell topbar">
        <a className="brand" href="#board"><img src="/paw.svg" alt=""/><span>TajaEkor</span></a>
        <nav aria-label={t('Main','Utama')}>
          {tabs.map(({ id, label, ms, icon: Icon }) => <a key={id} href={'#' + id}
            aria-current={tab.id === id ? 'page' : undefined}><Icon size={16}/><span>{t(label,ms)}</span></a>)}
        </nav>
        <div className="row top-actions">
          <LanguageSwitch/>
          <button className="btn secondary impact" onClick={() => setModal('impact')} aria-label={t('Impact & AI','Impak & AI')}>
            <ChartNoAxesColumn size={17}/><span>{t('Impact & AI','Impak & AI')}</span></button>
        </div>
      </div>
    </header>
    <main className="shell">
      <div>{tab.id !== 'board' && <div className="intro row"><h1><span>{title}</span></h1></div>}</div>
      {tabs.filter(item => visited.includes(item.id)).map(({ id, Page }) => <div key={id} hidden={tab.id !== id}><Page/></div>)}
      <footer className="row flex-wrap">
        <span>{t('Finish Every Care Milestone · $0 ML Inference Fundraising & CSR Engine for PetFinder.my',
          'Lengkapkan Setiap Sasaran Penjagaan · Platform kutipan dana dan CSR untuk PetFinder.my dengan kos inferens ML $0')}</span>
        <button className="link" onClick={() => setModal('about')}><CircleHelp size={17}/><span>{t('How it works','Cara berfungsi')}</span></button>
      </footer>
    </main>
    <div>{modal && <Modal title={modal === 'impact' ? t('Impact & AI','Impak & AI') : t('How TajaEkor works','Cara TajaEkor berfungsi')}
      wide={modal === 'impact'} close={() => setModal('')}>
      {modal === 'impact' ? <Impact/> : <div className="stack">
        <p><span>{t('All demo profiles are fictional. All payments are simulated. No money changes hands.',
          'Semua profil demo adalah rekaan. Semua bayaran ialah simulasi. Tiada wang dipindahkan.')}</span></p>
        <h3><span>{t('Finish a goal','Capai sasaran')}</span></h3>
        <p><span>{t('MMAS favours goals close to completion and pets at risk of a long wait. Each completed goal lowers that pet’s priority. Extra funds follow the new ranking.',
          'MMAS mengutamakan sasaran yang hampir tercapai dan haiwan yang mungkin menunggu lama. Setiap sasaran tercapai menurunkan keutamaan haiwan itu. Baki mengikut kedudukan baharu.')}</span></p>
        <p><span>{t('90% goes to care. Eligible gifts receive a 1:1 match on the pledged amount up to RM 25 while funds last. Referral credits are separate.',
          '90% untuk penjagaan. Dana CSR memadankan sumbangan layak 1:1 sehingga RM 25 selagi dana masih ada. Kredit rujukan dikira berasingan.')}</span></p>
        <details><summary><span>{t('How the AI works','Cara AI berfungsi')}</span></summary>
          <p><span>{t('Two trained ONNX models run in your browser. Only images with a dog or cat probability of at least 25% reach the second model. Photos stay on your device.',
            'Dua model ONNX terlatih berjalan dalam pelayar. Hanya foto dengan kebarangkalian anjing atau kucing sekurang-kurangnya 25% diproses oleh model kedua. Foto kekal pada peranti anda.')}</span></p>
          <p><span>{t('A trained LightGBM model estimates adoption risk. Another checks activity signals for fraud. The duplicate check sends photo and text fingerprints only.',
            'Model LightGBM menganggar risiko menunggu keluarga. Model lain menyemak aktiviti penipuan. Semakan salinan hanya menghantar kod foto dan teks.')}</span></p>
        </details>
      </div>}
    </Modal>}</div>
  </>
}
function Root() {
  const embed = new URLSearchParams(location.search).get('embed') === 'rescuer'
  const { t } = useLanguage()
  const widgetTitle = t('Rescuer Widget','Widget Penyelamat')
  useEffect(() => { if (embed) document.title = 'TajaEkor · ' + widgetTitle }, [embed, widgetTitle])
  return embed ? <><div className="row embedded"><b>TajaEkor</b><LanguageSwitch/></div><Rescuer embed/></> :
    <CareProvider><App/></CareProvider>
}
createRoot(document.getElementById('root')!).render(<ErrorBoundary><LanguageProvider><Root/></LanguageProvider></ErrorBoundary>)
