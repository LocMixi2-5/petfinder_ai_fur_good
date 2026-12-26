import { useState } from 'react'
import { BadgeCheck, Building2, CreditCard, Download, Heart, Link2, QrCode } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { currency, percent, type LedgerState, type Result } from './core/contract'
import { milestoneState } from './core/mmas'
import type { Pet } from './core/twins'
import { simulate } from './client'
import { exportCard, type Design } from './card'
import type { Tier } from './core/collectible'
import { ErrorText, Modal } from './components'
import { rm, useLanguage } from './language'

export function Checkout({ pet, tier, ledger, design, close, approve, setTier }: {
  pet: Pet; tier: Tier; ledger: LedgerState; design?: Design
  close: () => void; approve: (result: Result) => void; setTier: (tier: Tier) => void
}) {
  const { lang, t, milestone } = useLanguage()
  const [method, setMethod] = useState(0)
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [match, setMatch] = useState(true)
  const [copied, setCopied] = useState(false)
  const [link, setLink] = useState('')
  const labels = ['FPX', 'DuitNow QR', 'Stripe']
  const icons = [Building2, QrCode, CreditCard]
  const approved = result?.status === 'approved'
  const name = pet.display_name
  const active = milestoneState(pet.milestones, pet.care_raised_myr + ledger.pet_raised_myr[pet.pet_id])
  const pool = ledger.csr_pool
  const eligible = pool.remaining_myr > 0 && currency.default_csr_pool.focus_milestone_types.includes(active.active_milestone?.id)
  const bonus = Math.min(pool.remaining_myr, pool.max_match_per_pledge_myr, tier.amount_myr * pool.match_ratio)
  async function pay() {
    setBusy(true)
    setError('')
    try {
      const receipt = await simulate(pet.pet_id, tier, currency.payment_methods_simulated[method], design?.photo.ms, undefined, eligible && match)
      setResult(receipt)
      if (receipt.status === 'approved') approve(receipt)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  async function share() {
    const url = new URL('/', location.origin)
    url.searchParams.set('ref', result!.pledge_id)
    setLink(url.href)
    try { await navigator.clipboard.writeText(url.href); setCopied(true) } catch { setCopied(false) }
  }
  const captions = [
    t('FPX Online Banking · Demo bank (MY)', 'Perbankan dalam talian FPX · Bank demo (MY)'),
    t('DuitNow QR · Demo only. This code cannot take payments.', 'DuitNow QR · Kod demo ini tidak boleh menerima bayaran.'),
    t('Stripe Sandbox · Test card ending 4242','Stripe Sandbox · Kad ujian berakhir dengan 4242'),
  ]
  const title = design ? t('HD certificate unlocked','Sijil HD dibuka') : t('Pledge approved','Sumbangan diluluskan')
  return <Modal title={approved ? title : t('Sponsor ','Taja ') + name} close={() => { if (!busy) close() }}>
    {approved && result ? <div key="receipt" className="stack">
      <div className="success-line"><BadgeCheck size={24}/><span>{t('Milestones completed · ','Sasaran tercapai · ') + result.completed_milestones_count}</span></div>
      <p><span>{t('Simulated pledge. No money was charged.', 'Simulasi sumbangan. Tiada bayaran dikenakan.')}</span></p>
      <div className="note">
        <h3><span>{t('Demo receipt','Resit demo') + ' · ' + rm(tier.amount_myr)}</span></h3>
        {([
          [t('Shelter care · 90%','Penjagaan · 90%'), result.receipt.shelter_share_myr],
          [t('Platform · 8%','Platform · 8%'), result.receipt.platform_share_myr],
          [t('Payment fee · 2%','Fi bayaran · 2%'), result.receipt.gateway_est_myr],
          [t('CSR match','Padanan CSR'), result.csr_match_myr],
          [t('Separate referral credit','Kredit rujukan berasingan'), result.sponsor_match_myr],
        ] as const).map(([label,value]) => <div key={label} className="row"><span>{label}</span><span>{rm(value)}</span></div>)}
        <small className="break-all" translate="no"><span>{result.pledge_id}</span></small>
      </div>
      <div className="allocations">
        {result.allocations.map(a => <div className="row item" key={a.pet_id + a.milestone_id}>
          <div><b><span>{a.pet_id === pet.pet_id ? name : a.pet_id.charAt(0).toUpperCase() + a.pet_id.slice(1)}</span></b>
            <small><span>{milestone(a.milestone_id) + (a.completed_now ? t(' · Completed ✓',' · Selesai ✓') : t(' · In progress',' · Sedang dibiayai'))}</span></small></div>
          <b><span>{rm(a.applied_myr)}</span></b>
        </div>)}
      </div>
      <div className="contents">{design ? <button className="primary btn" onClick={() =>
        exportCard({ ...design, receipt: result }).catch(() => setError('Certificate unavailable. Please retry.'))}>
        <Download size={18}/><span>{t('Download HD certificate','Muat turun sijil HD')}</span>
      </button> : <button className="primary btn" onClick={close}><span>{t('See updated board','Lihat papan terkini')}</span></button>}</div>
      <button className="secondary btn" onClick={share}><Link2 size={16}/><span>{copied ? t('Copied','Disalin') : t('Copy referral link','Salin pautan rujukan')}</span></button>
      <div>{link && !copied && <input readOnly value={link} aria-label={t('Referral link','Pautan rujukan')} onFocus={e => e.target.select()}/>}</div>
      <ErrorText message={error}/>
    </div> : <div key="checkout" className="stack">
      <div><b><span>{milestone(active.active_milestone?.id) + ' · ' + rm(active.active_remaining_myr) + t(' left',' lagi')}</span></b>
        <p><span>{t('Each amount funds the goal above first. MMAS directs any extra to the next goal. No real payment.', 'Sumbangan membiayai sasaran di atas dahulu. MMAS mengagihkan baki ke sasaran seterusnya. Tiada bayaran sebenar.')}</span></p></div>
      <div className="space-y-2">{currency.tiers.map(option =>
        <button key={option.id} disabled={busy} className="choice share-choice" aria-pressed={tier === option} onClick={() => setTier(option)}>
          <span><b><span>{rm(option.amount_myr) + ' · ' + (lang === 'ms' ? option.label_ms : option.label)}</span></b>
            <small><span>{'US$ ' + option.amount_usd.toFixed(2) + ' · ' + rm(option.amount_myr * .9) + t(' to care',' untuk penjagaan')}</span></small></span>
          <span className="radio"/>
        </button>)}</div>
      <div>{eligible && <label className="checkline"><input type="checkbox" disabled={busy} checked={match} onChange={e => setMatch(e.target.checked)}/>
        <span>{t('Apply 1:1 CSR match · +','Gunakan padanan CSR 1:1 · +') + rm(bonus)}</span></label>}</div>
      <div className="seg" role="group" aria-label={t('Payment method','Kaedah bayaran')}>{labels.map((label, i) => {
        const Icon = icons[i]
        return <button key={label} disabled={busy} aria-pressed={method === i} onClick={() => setMethod(i)}>
          <Icon size={16}/><span>{label}</span>
        </button>
      })}</div>
      {/* Keep the QR anchor independent of any text replaced by Translate. */}
      <div className="note text-center" aria-live="polite">
        <div>{method === 1 && <QRCodeSVG className="mx-auto mb-2" size={112}
          value={'TajaEkor DEMO / ' + name + ' / RM ' + tier.amount_myr + ' / No payment'}/>}</div>
        <p key={method}><span>{captions[method]}</span></p>
      </div>
      <div className="contents">
        {result && <p role="status" className="error"><span>{(result.status === 'challenged'
          ? t('Review required','Perlu semakan') : t('Blocked','Disekat')) + t(' · Fraud risk ',' · Risiko penipuan ') + percent(result.fraud_score)}</span></p>}
        <ErrorText message={error}/>
      </div>
      <button className="primary btn" disabled={busy || !active.active_milestone} onClick={pay}>
        <Heart size={18}/><span>{busy ? t('Checking…','Menyemak…') : t('Simulate RM ' + tier.amount_myr + ' pledge','Simulasi sumbangan RM ' + tier.amount_myr)}</span>
      </button>
    </div>}
  </Modal>
}
