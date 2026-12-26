import { useState } from 'react'
import { ArrowRight, BadgeCheck, Download, Landmark, ShieldCheck } from 'lucide-react'
import { allocate } from './client'
import { all, FilterFields, useCare } from './Board'
import { ErrorText } from './components'
import { percent, receiptCampaign, receiptHash, type Campaign, type CsrResult, type Summary } from './core/contract'
import { money } from './core/mmas'
import { rm, useLanguage } from './language'

const defaults: Campaign = {
  ...all, sponsor_name: 'Malaysia Pet-Care Fund', budget_myr: 2000, max_share_per_pet: .2,
  mode: 'direct_milestones', region_filter: 'other_states', commit_to_ledger: false,
}

function download(name: string, blob: Blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'TajaEkor-ESG-' + name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}

function Comparison({ campaign, receipt }: { campaign: Campaign; receipt: CsrResult }) {
  const { t, milestone } = useLanguage()
  const { receipt_hash_sha256: hash, ...result } = receipt
  const { mmas_plan: plan, baseline_static_65_35: base, lift_vs_static: lift } = result
  const rows: [keyof Summary, string][] = [
    ['completed_milestones',t('Completed milestones','Sasaran tercapai')],
    ['unique_pets_supported',t('Unique pets supported','Haiwan dibantu')],
    ['care_days_funded',t('Care-days funded','Hari penjagaan dibiayai')],
    ['stranded_myr',t('Stranded RM','Baki RM separa dibiayai')],
    ['gini',t('Funding Gini','Gini pembiayaan')],
    ['overfunded_myr',t('Overfunding','Lebihan pembiayaan')],
  ]
  const format = (key: keyof Summary, value: number) => key.endsWith('_myr') ? rm(value) : key === 'gini' ? value.toFixed(4) : String(value)
  const topup = campaign.mode === 'match_pool_topup'
  const mode = topup ? t('1:1 Match Pool Top-Up','Tambah dana padanan 1:1') : t('Direct Milestone Funding','Pembiayaan sasaran secara langsung')
  const status = result.committed ? t('Recorded in demo ledger','Direkod dalam lejar demo') : t('Preview only','Pratonton sahaja')
  const title = t('Audited ESG/CSR Impact Certificate','Sijil Impak ESG/CSR Beraudit')
  const approval = t('Model 4 · Approved','Model 4 · Diluluskan') + ' · ' + (result.fraud_score * 100).toFixed(1) + '%' + t(' fraud risk',' risiko penipuan')
  const totals = new Map<string, typeof plan.allocations[number]>()
  for (const a of plan.allocations) {
    const key = a.pet_id + '/' + a.milestone_id
    totals.set(key, { ...a, applied_myr: money(a.applied_myr + (totals.get(key)?.applied_myr ?? 0)) })
  }
  const available = result.split.shelter_92pct_myr
  const assigned = money(plan.allocations.reduce((sum,a) => sum + a.applied_myr,0))
  const balance = money(available - assigned)
  const funds = rm(available) + t(' for care · ',' untuk penjagaan · ') + rm(result.split.platform_8pct_myr) + t(' for operations',' untuk operasi')
  const applied = topup ? t('Pool only. These plans are projections until donors give.', 'Dana padanan sahaja. Pelan ini ialah unjuran sehingga sumbangan diterima.')
    : rm(assigned) + t(' assigned · ',' diperuntukkan · ') + rm(balance) + t(' unallocated',' belum diperuntukkan')
  const simulation = t('Simulation · SHA-256 integrity check only. No external audit.', 'Simulasi · Semakan integriti SHA-256 sahaja. Tiada audit luar.')
  function exportPng() {
    const canvas = document.createElement('canvas')
    canvas.width = 1440
    canvas.height = 1240
    const c = canvas.getContext('2d')!
    c.fillStyle = '#f6efe2'
    c.fillRect(0,0,1440,1240)
    c.strokeStyle = '#b68b46'
    c.lineWidth = 4
    c.strokeRect(36,36,1368,1168)
    const line = (value: string, y: number, font = '600 29px "DM Sans"', color = '#1e3f35', x = 100, width = 1230) => {
      c.fillStyle = color
      c.font = font
      c.fillText(value,x,y,width)
    }
    line('TajaEkor  /  ' + title,125,'bold 48px Georgia')
    line(campaign.sponsor_name + '  ·  ' + rm(campaign.budget_myr),208,'bold 51px Georgia','#b85a3a')
    line(mode + ' · ' + status,268)
    line(funds,315)
    line(applied,362)
    line('MMAS',456,undefined,undefined,785)
    line(t('Static','Statik'),456,undefined,undefined,1100)
    rows.forEach(([key,label],i) => {
      const y = 520+i*63
      line(label,y)
      line(format(key,plan[key]),y,'bold 34px Georgia','#b85a3a',785,280)
      line(format(key,base[key]),y,'bold 34px Georgia','#1e3f35',1100,245)
    })
    line(approval + ' · ' + result.timestamp_utc,938)
    line('SHA-256',1002,'700 24px "DM Sans"','#b85a3a')
    line(hash,1048,'26px monospace')
    line(simulation,1142,'500 25px "DM Sans"')
    canvas.toBlob(blob => { if (blob) download(result.allocation_id + '.png',blob) })
  }
  return <div className="stack" data-lift={lift.extra_milestones}>
    <div className="row flex-wrap"><h2><span>{t('Funding comparison','Perbandingan pembiayaan')}</span></h2>
      <span className="match">{(lift.extra_milestones > 0 ? '+' : '') + lift.extra_milestones + t(' milestones',' sasaran')}</span></div>
    <div><b><span>{campaign.sponsor_name + ' · ' + status}</span></b><p><span>{funds}</span></p><p><span>{applied}</span></p></div>
    <table className="comparison">
      <thead><tr><th><span>{t('Outcome','Hasil')}</span></th><th><span>TajaEkor MMAS</span></th><th><span>{t('Static baseline','Asas statik')}</span></th></tr></thead>
      <tbody>{rows.map(([key,label]) => <tr key={key}><th><span>{label}</span></th>
        <td><span>{format(key,plan[key])}</span></td><td><span>{format(key,base[key])}</span></td></tr>)}</tbody>
    </table>
    <small><span>{t('Both use the same starting balances. Static funds the highest risks first without a cap. Stranded RM is money in unfinished goals. A lower Gini means funding is more evenly shared.',
      'Kedua-duanya menggunakan baki awal yang sama. Kaedah statik mendahulukan risiko tertinggi tanpa had. Baki separa ialah wang dalam sasaran belum selesai. Gini lebih rendah bermakna agihan lebih sekata.')}</span></small>
    <div className="certificate stack">
      <h3><span>{title}</span></h3>
      <div className="row"><ShieldCheck size={19}/><span>{approval}</span></div>
      <div><small><span>SHA-256</span></small><code translate="no"><span>{hash}</span></code></div>
      <div className="flex flex-wrap gap-2">
        <button className="secondary btn" onClick={() => download(result.allocation_id + '.json',
          new Blob([JSON.stringify({ campaign: receiptCampaign(campaign), result, receipt_hash_sha256: hash }, null, 2)], { type: 'application/json' }))}>
          <Download size={16}/><span>{t('Download JSON','Muat turun JSON')}</span></button>
        <button className="secondary btn" onClick={exportPng}><Download size={16}/><span>{t('Download PNG','Muat turun PNG')}</span></button>
      </div>
      <small><span>{simulation}</span></small>
    </div>
    <h3><span>{t('Pet allocations','Agihan mengikut haiwan') + ' · ' + plan.unique_pets_supported}</span></h3>
    <div className="allocations">{[...totals].map(([key,a]) => <div key={key} className="row item">
      <div><b><span>{a.display_name + ' · ' + a.state_name}</span></b><small><span>{milestone(a.milestone_id)}</span></small></div>
      <b><span>{rm(a.applied_myr)}</span></b><div>{a.completed_now && <BadgeCheck size={18}/>}</div>
    </div>)}</div>
  </div>
}

export function CSR() {
  const { t } = useLanguage()
  const { refresh } = useCare()
  const [form, setForm] = useState(defaults)
  const [result, setResult] = useState<CsrResult>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function update(change: Partial<Campaign>) {
    setForm({ ...form, ...change })
    setResult(undefined)
    setError('')
  }
  async function optimize() {
    setBusy(true)
    setError('')
    setResult(undefined)
    try {
      const data = await allocate({ ...form, sponsor_name: form.sponsor_name.trim() })
      const { receipt_hash_sha256, ...payload } = data
      if (receipt_hash_sha256 !== await receiptHash({ ...form, sponsor_name: form.sponsor_name.trim() }, payload)) {
        throw new Error('Receipt verification failed.')
      }
      setResult(data)
      if (data.committed) refresh()
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return <div className="desk">
    <fieldset disabled={busy} className="panel stack">
      <h2><Landmark/><span>{t('Sponsor settings','Tetapan penaja')}</span></h2>
      <label><span>{t('Sponsor name','Nama penaja')}</span><input maxLength={96} value={form.sponsor_name} onChange={e => update({ sponsor_name: e.target.value })}/></label>
      <label><span className="row"><span>{t('Budget','Bajet')}</span><b><span>{rm(form.budget_myr)}</span></b></span>
        <input type="range" min={500} max={50000} step={100} value={form.budget_myr} onChange={e => update({ budget_myr: +e.target.value })}/>
        <span className="row"><small>RM 500</small><small>RM 50,000</small></span></label>
      <label><span>{t('Mode','Mod')}</span><select value={form.mode} onChange={e => update({ mode: e.target.value as Campaign['mode'] })}>
        <option value="direct_milestones">{t('Direct Milestone Funding','Pembiayaan sasaran secara langsung')}</option>
        <option value="match_pool_topup">{t('1:1 Match Pool Top-Up','Tambah dana padanan 1:1')}</option>
      </select></label>
      <div className="contents">{form.mode === 'match_pool_topup' && <small><span>{t('92% joins the shared pool. Filters apply to the projection only.',
        '92% masuk ke dana bersama. Penapis hanya untuk unjuran.')}</span></small>}</div>
      <FilterFields value={form} update={update}/>
      <label><span>{t('Maximum per pet · ','Had setiap haiwan · ') + percent(form.max_share_per_pet)}</span>
        <input type="range" min={5} max={50} step={1} value={Math.round(form.max_share_per_pet*100)} onChange={e => update({ max_share_per_pet: +e.target.value / 100 })}/></label>
      <label className="checkline"><input type="checkbox" checked={form.commit_to_ledger} onChange={e => update({ commit_to_ledger: e.target.checked })}/>
        <span>{t('Record in simulated ledger','Rekod dalam lejar simulasi')}</span></label>
      <button className="btn primary" disabled={!form.sponsor_name.trim() || !!result?.committed} onClick={optimize}>
        <span>{busy ? t('Checking…','Menyemak…') : t('Optimize with MMAS','Optimumkan dengan MMAS')}</span><ArrowRight size={17}/></button>
    </fieldset>
    <section className="panel stack" aria-live="polite">
      <ErrorText message={error}/>
      {result?.status === 'approved' ? <Comparison campaign={{ ...form, sponsor_name: form.sponsor_name.trim() }} receipt={result}/>
        : result ? <p role="alert"><span>{result.status === 'blocked' ? t('Blocked by Fraud Shield','Disekat oleh Perisai Penipuan') : t('Review required','Semakan diperlukan')}</span></p>
        : <div className="desk-intro">
          <Landmark size={36}/><h2><span>{t('Compare two ways to fund care','Bandingkan dua cara membiayai penjagaan')}</span></h2>
          <strong><span>{rm(money(form.budget_myr*.92))}</span></strong><p><span>{t('92% for care · 8% for operations · no gateway fee',
            '92% untuk penjagaan · 8% untuk operasi · tiada fi bayaran')}</span></p>
          <p><span>{t('See how many goals you can finish with your budget. Preview a plan before recording it. All funds are simulated.',
            'Lihat jumlah sasaran yang boleh dicapai. Semak pelan sebelum merekodnya. Semua dana ialah simulasi.')}</span></p>
        </div>}
    </section>
  </div>
}
