import { useState } from 'react'
import { BadgeCheck, Building2, CreditCard, Download, Heart, Link2, QrCode } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { currency, percent, type Result } from './core/contract'
import { simulate } from './client'
import { exportCard, type Design } from './card'
import { careShare, type Tier } from './core/collectible'
import { ErrorText, Modal } from './components'

export function Checkout({ design, close, approve, setTier }: {
  design: Design; close: () => void; approve: (result: Result) => void; setTier: (tier: Tier) => void
}) {
  const { tier } = design
  const [method, setMethod] = useState(0)
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [link, setLink] = useState('')
  const labels = ['FPX', 'DuitNow QR', 'Stripe']
  const icons = [Building2, QrCode, CreditCard]
  const approved = result?.status === 'approved'
  const name = design.twin.display_name
  async function pay() {
    setBusy(true)
    setError('')
    try {
      const receipt = await simulate(design.twin.pet_id, tier, currency.payment_methods_simulated[method], design.photo.ms)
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
    'FPX Online Banking · Demo bank (MY)',
    'DuitNow QR · Demo only. This code cannot take payments.',
    'Stripe Sandbox · Test card ending 4242',
  ]
  return <Modal title={approved ? 'HD PawCard unlocked' : 'Sponsor ' + name} close={() => { if (!busy) close() }}>
    {approved && result ? <div key="receipt" className="stack">
      <BadgeCheck className="text-emerald-600" size={42}/>
      <p>{'Your RM ' + tier.amount_myr + ' pledge for ' + name + ' was a test. No money was charged.'}</p>
      <div className="note">
        <h3>Demo receipt</h3>
        <div className="row"><span>Rescuer</span><span>{'RM ' + result.receipt.shelter_share_myr.toFixed(2)}</span></div>
        <div className="row"><span>Platform</span><span>{'RM ' + result.receipt.platform_share_myr.toFixed(2)}</span></div>
        <div className="row"><span>Payment fee estimate</span><span>{'RM ' + result.receipt.gateway_est_myr.toFixed(2)}</span></div>
        <div className="row"><span>Sponsor match</span><span>{'RM ' + result.sponsor_match_myr.toFixed(2)}</span></div>
        <small className="break-all" translate="no"><span>{result.pledge_id}</span></small>
      </div>
      <button className="primary btn" onClick={() => exportCard({ ...design, receipt: result.receipt })}>
        <Download size={18}/><span>Download HD PawCard</span>
      </button>
      <button className="secondary btn" onClick={share}><Link2 size={16}/><span>{copied ? 'Copied' : 'Copy referral link'}</span></button>
      <div className="contents">
        {link && !copied && <input readOnly value={link} aria-label="Referral link" onFocus={e => e.target.select()}/>}
      </div>
      <small>Each visitor’s first approved pledge through your link adds a simulated RM 2.</small>
    </div> : <div key="checkout" className="stack">
      <p>Choose how to help. This is a demo. No money will be taken.</p>
      <div className="space-y-2">{currency.tiers.map(t =>
        <button key={t.id} disabled={busy} className="choice share-choice" aria-pressed={tier === t} onClick={() => setTier(t)}>
          <span><b><span>{'RM ' + t.amount_myr + ' · ' + careShare(t).title}</span></b>
            <small><span>{'US$ ' + t.amount_usd.toFixed(2)}</span></small>
            <small><span>{careShare(t).description}</span></small></span>
          <span className="radio"/>
        </button>)}</div>
      <div className="seg" role="group" aria-label="Payment method">{labels.map((label, i) => {
        const Icon = icons[i]
        return <button key={label} disabled={busy} aria-pressed={method === i} onClick={() => setMethod(i)}>
          <Icon size={16}/><span>{label}</span>
        </button>
      })}</div>
      {/* Translate can replace caption text. Keep the QR insertion point independent. */}
      <div className="note text-center" aria-live="polite">
        <div>{method === 1 && <QRCodeSVG className="mx-auto mb-2" size={112}
          value={'PawSpark DEMO ONLY / ' + name + ' / RM ' + tier.amount_myr + ' / No payment'}/>}</div>
        <p key={method}><span>{captions[method]}</span></p>
      </div>
      <div className="contents">
        {result && <p role="status" className="error">
          <span>{result.status === 'challenged' ? 'We need to check this pledge.' : 'This pledge was blocked.'}</span>
          <span>{' Fraud risk: ' + percent(result.fraud_score) + '. No money was taken.'}</span>
        </p>}
        <ErrorText message={error}/>
      </div>
      <button className="primary btn" disabled={busy} onClick={pay}>
        <Heart size={18}/><span>{busy ? 'Checking…' : 'Simulate RM ' + tier.amount_myr + ' pledge'}</span>
      </button>
    </div>}
  </Modal>
}
