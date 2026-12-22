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
  return <Modal title={approved ? 'HD PawCard unlocked' : 'Sponsor ' + name} close={() => { if (!busy) close() }}>
    {approved && result ? <div className="stack">
      <BadgeCheck className="text-emerald-600" size={42}/>
      <p>Your simulated RM {tier.amount_myr} {careShare(tier).title} supports {name}. No money was charged.</p>
      <div className="note">
        <h3>Simulated receipt</h3>
        <div className="row"><span>Rescuer</span>RM {result.receipt.shelter_share_myr.toFixed(2)}</div>
        <div className="row"><span>Platform</span>RM {result.receipt.platform_share_myr.toFixed(2)}</div>
        <div className="row"><span>Gateway estimate</span>RM {result.receipt.gateway_est_myr.toFixed(2)}</div>
        <div className="row"><span>Sponsor match</span>RM {result.sponsor_match_myr.toFixed(2)}</div>
        <small>{result.pledge_id}</small>
      </div>
      <button className="primary btn" onClick={() => exportCard({ ...design, receipt: result.receipt })}>
        <Download size={18}/> Download HD PawCard
      </button>
      <button className="secondary btn" onClick={share}><Link2 size={16}/>{copied ? 'Copied' : 'Copy referral link'}</button>
      {link && !copied && <input readOnly value={link} aria-label="Referral link" onFocus={e => e.target.select()}/>}
      <small>A first approved pledge through your link adds a simulated RM 2 match per visitor.</small>
    </div> : <div className="stack">
      <p>Choose a care share to unlock your HD card. Payments are simulated and care costs are estimates.</p>
      <div className="space-y-2">{currency.tiers.map(t =>
        <button key={t.id} disabled={busy} className="choice share-choice" aria-pressed={tier === t} onClick={() => setTier(t)}>
          <span><b>RM {t.amount_myr} · {careShare(t).title}</b> <small>US$ {t.amount_usd.toFixed(2)}</small>
            <small>{careShare(t).description}</small></span>
          <span className="radio"/>
        </button>)}</div>
      <div className="seg">{labels.map((label, i) => {
        const Icon = icons[i]
        return <button key={label} disabled={busy} aria-pressed={method === i} onClick={() => setMethod(i)}><Icon size={16}/>{label}</button>
      })}</div>
      <div className="note text-center">{method === 1 && <QRCodeSVG className="mx-auto mb-2" size={112}
        value={'PawSpark DEMO ONLY / ' + name + ' / RM ' + tier.amount_myr + ' / No payment'} />}
        {['FPX Online Banking · Demo bank (MY)', 'DuitNow QR · Non-payment demo code', 'Stripe Sandbox · Test card ending 4242'][method]}</div>
      {result && <p role="status" className="error">Pledge {result.status} · {percent(result.fraud_score)} fraud score.
        {result.status === 'challenged' ? ' Verification would be required.' : ' Try again later.'} No funds allocated.</p>}
      <ErrorText message={error}/>
      <button className="primary btn" disabled={busy} onClick={pay}>
        <Heart size={18}/>{busy ? 'Checking…' : 'Simulate RM ' + tier.amount_myr + ' pledge'}
      </button>
    </div>}
  </Modal>
}
