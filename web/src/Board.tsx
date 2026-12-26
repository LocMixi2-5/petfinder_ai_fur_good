import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, BadgeCheck, Heart, MapPin, RefreshCw, Sparkles } from 'lucide-react'
import { currency, states, twins, type Filters, type LedgerState, type Result } from './core/contract'
import { balances, eligible, rankBoard } from './core/mmas'
import { petImage, type Pet } from './core/twins'
import { loadCatalog } from './photos'
import { useLanguage, rm } from './language'
import { getLedger } from './client'
import { ErrorText } from './components'
import { Checkout } from './Checkout'

interface Live {
  ledger?: LedgerState
  catalog?: Awaited<ReturnType<typeof loadCatalog>>
  refresh: () => void
  error: string
  recent?: Result
  approved: (result: Result) => void
}
const Care = createContext<Live | null>(null)
export const useCare = () => useContext(Care)!

export function CareProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Live['catalog']>()
  const [ledger, setLedger] = useState<LedgerState>()
  const [recent, setRecent] = useState<Result>()
  const [error, setError] = useState('')
  const [catalogError, setCatalogError] = useState('')
  const seq = useRef(0)
  const refresh = useCallback(() => {
    const id = ++seq.current
    setError('')
    getLedger().then(snapshot => { if (id === seq.current) setLedger(snapshot) })
      .catch(e => { if (id === seq.current) setError(e.message) })
  }, [])
  useEffect(() => {
    loadCatalog().then(setCatalog).catch(() => setCatalogError('Pet data unavailable. Please reload the page.'))
    refresh()
    const focus = () => { if (!document.hidden) refresh() }
    document.addEventListener('visibilitychange', focus)
    return () => document.removeEventListener('visibilitychange', focus)
  }, [refresh])
  const approved = (result: Result) => { setRecent(result); refresh() }
  return <Care.Provider value={{ catalog, ledger, recent, approved, refresh, error: catalogError || error }}>{children}</Care.Provider>
}

export const all: Filters = { species_filter: 'all', region_filter: 'all', milestone_focus: 'all' }
export function FilterFields({ value, update, board = false }: {
  value: Filters; update: (fields: Partial<Filters>) => void; board?: boolean
}) {
  const { t, speciesName, milestone } = useLanguage()
  return <>
    <label><span>{t('Region','Wilayah')}</span>
      <select value={value.region_filter} onChange={e => update({ region_filter: e.target.value })}>
        <option value="all">{t('All Malaysia','Seluruh Malaysia')}</option>
        <option value="other_states">{t('Outside Klang Valley','Luar Lembah Klang')}</option>
        <option value="klang_valley">{t('Klang Valley','Lembah Klang')}</option>
      </select></label>
    <label><span>{t('Species','Spesies')}</span>
      <select value={value.species_filter} onChange={e => update({ species_filter: e.target.value as Filters['species_filter'] })}>
        <option value="all">{t('Dogs & cats','Anjing dan kucing')}</option>
        {['Dog','Cat'].map(s => <option key={s} value={s}>{speciesName(s)}</option>)}
      </select></label>
    <label><span>{t('Milestone','Sasaran penjagaan')}</span>
      <select value={value.milestone_focus} onChange={e => update({ milestone_focus: e.target.value })}>
        <option value="all">{t('All milestones','Semua sasaran')}</option>
        {twins.discrete_milestones_rules.filter(m => board || currency.default_csr_pool.focus_milestone_types.includes(m.id))
          .map(m => <option key={m.id} value={m.id}>{milestone(m.id)}</option>)}
      </select></label>
  </>
}

export function Board() {
  const { t, speciesName, milestone } = useLanguage()
  const { ledger, catalog, refresh, approved, recent, error } = useCare()
  const [filters, setFilters] = useState(all)
  const [state, setState] = useState(0)
  const [limit, setLimit] = useState(6)
  const [target, setTarget] = useState<Pet>()
  const [tier, setTier] = useState(currency.tiers[1])
  const pool = ledger?.csr_pool.remaining_myr ?? 0
  const rows = ledger && catalog ? rankBoard(catalog.pets, balances(catalog.pets, ledger.pet_raised_myr)) : []
  const visible = rows.filter(r => (!state || r.pet.state_id === state) && eligible(r.pet, filters, r.state.active_milestone.id))
  const finished = recent?.allocations.filter(a => a.completed_now) ?? []
  const reset = () => { setFilters(all); setState(0); setLimit(6) }
  return <div className="board">
    <div className="board-hero">
      <div>
        <div className="eyebrow"><Heart size={15} fill="currentColor"/><span>{t('Finish Every Care Milestone','Lengkapkan Setiap Sasaran Penjagaan')}</span></div>
        <h1><span>{t('Finish-Line Care Board','Papan Sasaran Penjagaan')}</span></h1>
        <p><span>{t('Help a pet reach a care goal. Extra funds follow the new ranking.',
          'Bantu haiwan di pusat perlindungan mencapai sasaran penjagaan. Baki sumbangan disalurkan kepada haiwan seterusnya.')}</span></p>
        <div className="pool">
          <div className="contents">{pool > 0 && <span className="match-active"><Sparkles size={15}/><span>{t('2x CSR Match Active','Padanan CSR 2x Aktif')}</span></span>}</div>
          <span>{ledger ? rm(pool) + t(' left · up to RM 25 per pledge',' berbaki · sehingga RM 25 setiap sumbangan') : '…'}</span>
        </div>
      </div>
      <a className="studio-invite" href="#studio">
        <div className="pair"><img src="/pets/milo.jpg" alt=""/><img src="/pets/luna.jpg" alt=""/></div>
        <div><h3><span>{t('Pet Dedication Studio','Studio Dedikasi Haiwan')}</span></h3>
          <p><span>{t('Pair your pet with a rescue and make a keepsake certificate.','Padankan haiwan anda dengan haiwan yang diselamatkan dan cipta sijil kenangan.')}</span></p>
          <b><span>{t('Try a photo','Cuba dengan foto')}</span><ArrowRight size={16}/></b>
        </div>
      </a>
    </div>
    <div className="filter-bar">
      <label><span>{t('State','Negeri')}</span><select value={state} onChange={e => {
        setState(+e.target.value); setFilters({ ...filters, region_filter: 'all' }); setLimit(6)
      }}>
        <option value={0}>{t('All 15 states','Semua 15 negeri')}</option>
        {states.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select></label>
      <FilterFields board value={filters} update={change => {
        setFilters({ ...filters, ...change }); if (change.region_filter) setState(0); setLimit(6)
      }}/>
      <button className="link" onClick={reset}><span>{t('Reset','Set semula')}</span></button>
    </div>
    <ErrorText message={error}/>
    <div aria-live="polite">{finished.length > 0 && <div className="success-line">
      <BadgeCheck size={20}/><span>{t('Completed · ','Selesai · ') + finished.map(a =>
        catalog?.pets.find(p => p.pet_id === a.pet_id)?.display_name + ' — ' + milestone(a.milestone_id)).join(' / ')
        + t(' · Board re-ranked',' · Kedudukan dikemas kini')}</span>
    </div>}</div>
    <div className="row board-summary">
      <div><h2><span>{t('Pets near their next goal','Haiwan yang hampir mencapai sasaran')}</span><span className="count">{visible.length}</span></h2>
        <small><span>{t('Live MMAS ranking for RM 22.50 of care · Simulated gifts and profiles',
          'Kedudukan MMAS semasa bagi RM 22.50 · Simulasi sumbangan dan profil')}</span></small></div>
      <button className="link" onClick={refresh}><RefreshCw size={15}/><span>{t('Refresh','Muat semula')}</span></button>
    </div>
    <div className="care-grid">
      {visible.slice(0,limit).map(({pet, state: ms}) => {
        const need = ms.active_remaining_myr
        const active = ms.active_milestone
        return <article key={pet.pet_id} data-pet={pet.pet_id} data-milestone={active.id} className="care-card">
          <div className="pet-cover"><img src={petImage(pet)} alt={pet.display_name}/>
            <span className="location"><MapPin size={14}/><span>{pet.state_name}</span></span>
            <div>{need <= 25 && <span className="close-goal">{t('Only ','Hanya ') + rm(need) + t(' left',' lagi')}</span>}</div>
          </div>
          <div className="care-info">
            <div className="row"><h3><span>{pet.display_name}</span></h3>
              <small><span>{speciesName(pet.species) + ' · ' + pet.age_months + t(' months',' bulan')}</span></small></div>
            <p><span>{milestone(active.id)}</span></p>
            <div className="meter"><div style={{ width: (ms.active_progress*100) + '%' }}/></div>
            <div className="row"><small><span>{rm(ms.active_paid_myr) + ' / ' + rm(active.cost_myr)}</span></small>
              <b><span>{rm(need) + t(' to go',' lagi')}</span></b></div>
            <button className="btn primary" onClick={() => { setTier(currency.tiers[1]); setTarget(pet) }}>
              <Heart size={17}/><span>{t('Sponsor ','Taja ') + pet.display_name}</span>
            </button>
          </div>
        </article>
      })}
    </div>
    <div className="text-center mt-5">
      {!visible.length && !error && <p><span>{ledger && catalog ? t('No open goals here. Try another filter.','Tiada sasaran terbuka. Cuba penapis lain.') : t('Loading care goals…','Memuatkan sasaran…')}</span></p>}
      {visible.length > limit && <button className="btn secondary" onClick={() => setLimit(limit + 6)}><span>{t('Show more pets','Lihat lagi')}</span></button>}
    </div>
    <div>{target && ledger && <Checkout pet={target} tier={tier} setTier={setTier} ledger={ledger}
      approve={approved} close={() => setTarget(undefined)}/>}</div>
  </div>
}
