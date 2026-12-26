import { useState } from 'react'
import { ChevronDown, Fingerprint, ScanLine, ShieldCheck, Zap } from 'lucide-react'
import { checkPhoto, simulate, telemetry } from './client'
import { currency, fraud, percent, type Duplicate, type Result } from './core/contract'
import { scoreFraud } from './core/shield'
import { useLanguage } from './language'
import { useCare } from './Board'
import { Detection, ErrorText, Portrait, UploadButton, usePhoto, useModel } from './components'
import { description } from './Rescuer'

function verdict(status: Result['status'], bot: boolean) {
  if (status === 'challenged') return 'On hold — please check this pledge'
  if (status === 'blocked') return bot ? 'Blocked — bot attack stopped' : 'Blocked — please check recent activity'
  return bot ? 'Approved — the test bot got through' : 'Approved — normal donor'
}

export function Shield() {
  const { t } = useLanguage()
  const { approved } = useCare()
  const state = usePhoto('/pets/biscuit.jpg')
  const { model, error: modelError } = useModel(fraud)
  const [copy, setCopy] = useState(description)
  const [duplicate, setDuplicate] = useState<Duplicate>()
  const [bot, setBot] = useState(false)
  const [result, setResult] = useState<Result>()
  const [workerMs, setWorkerMs] = useState<number>()
  const [busy, setBusy] = useState<'photo' | 'checkout'>()
  const [error, setError] = useState<{ scan: boolean; message: string }>()
  const [sample, setSample] = useState(() => telemetry(10))
  const { photo } = state
  async function run(scan: boolean) {
    if (!photo) return
    setBusy(scan ? 'photo' : 'checkout')
    setError(undefined)
    setResult(undefined)
    try {
      if (scan) {
        const d = await checkPhoto(photo.hash, copy)
        setDuplicate(d)
        setSample(telemetry(10, d.min_hamming, bot))
      } else {
        const signals = telemetry(10, duplicate?.min_hamming, bot)
        setSample(signals)
        const t0 = performance.now()
        const out = await simulate('biscuit', currency.tiers[0], currency.payment_methods_simulated[0], photo.ms, signals)
        setWorkerMs(Math.max(1, Math.round(performance.now() - t0)))
        setResult(out)
        if (out.status === 'approved') approved(out)
      }
    } catch (e) { setError({ scan, message: (e as Error).message }) }
    finally { setBusy(undefined) }
  }
  return <>
    <p className="tab-intro">{t('Fraud Shield protects shelters and sponsors from two common scams. It checks for fake listings that reuse stolen pet photos and bots that spam RM 2 referral links.','Perisai Penipuan melindungi pusat perlindungan dan penaja daripada dua jenis penipuan. Ia mengesan iklan palsu yang menggunakan foto curi dan bot yang menyebarkan pautan rujukan RM 2.')}</p>
    <div className="two-col">
      <section className="panel stack">
        <div className="row flex-wrap">
          <h2><Fingerprint/><span>{t('1. Stolen photo check','1. Semakan foto curi')}</span></h2>
          <UploadButton state={{ ...state, pending: state.pending || !!busy, load: async file => {
            setDuplicate(undefined)
            setResult(undefined)
            setError(undefined)
            setSample(telemetry(10, 64, bot))
            await state.load(file)
          } }}/>
        </div>
        <ErrorText message={state.error}/><Detection state={state}/>
        <div className="pet-form items-center">
          <Portrait photo={photo}/>
          <p>{t('Click once to register this photo. Click a second time or upload a cropped copy and check again to see the duplicate alert.','Klik sekali untuk mendaftar foto. Klik lagi atau muat naik salinan yang dipangkas untuk melihat amaran pendua.')}</p>
        </div>
        <label><span>{t('Listing description','Penerangan iklan')}</span><textarea rows={3} value={copy} disabled={!!busy} onChange={e => setCopy(e.target.value)}/></label>
        <small>{t('Your photo stays on this device. We send short codes for the photo and words to check for copies.','Foto kekal pada peranti ini. Kami hanya menghantar kod ringkas foto dan perkataan untuk semakan salinan.')}</small>
        <button className="btn secondary" disabled={!photo || !!busy || state.pending} onClick={() => run(true)}>
          <ScanLine size={18}/><span>{busy === 'photo' ? t('Checking…','Menyemak…') : t('Check for duplicates','Semak pendua')}</span>
        </button>
        <div className="contents">
          {duplicate && <div className={'note verdict ' + (duplicate.is_duplicate ? 'caution' : 'clear')} role="status">
            <b><span>{duplicate.is_duplicate ? t('Duplicate photo alert — matches an earlier upload','Amaran foto pendua — sepadan dengan foto terdahulu') : t('Original photo — no duplicate found','Foto asal — tiada pendua ditemui')}</span></b>
            <p>{duplicate.is_duplicate ? t('Check who owns the photo before you post.','Semak pemilik foto sebelum menyiarkannya.') : t('We found no match in this demo. Some crops may go undetected.','Tiada padanan ditemui. Sesetengah foto yang dipangkas mungkin tidak dikesan.')}</p>
            <small><span>{t('64-bit dHash distance: ','Jarak dHash 64 bit: ') + duplicate.min_hamming + t(' (6 or less triggers an alert)',' (6 atau kurang mencetuskan amaran)')}</span></small>
            <small><code translate="no"><span>{photo?.hash}</span></code></small>
            <div className="contents">{duplicate.matched_pet_id &&
              <small className="break-all"><span>{t('Match ID: ','ID padanan: ') + duplicate.matched_pet_id}</span></small>}</div>
          </div>}
          <ErrorText message={error?.scan ? error.message : ''}/>
        </div>
      </section>
      <section className="panel stack">
        <h2><ShieldCheck/><span>{t('2. Bot & referral spam check','2. Semakan bot dan spam rujukan')}</span></h2>
        <p>{t('Try a normal donation or a bot attack. We’ll check a test payment of RM 10. No money will be taken.','Cuba sumbangan biasa atau serangan bot. Kami akan menyemak simulasi bayaran RM 10. Tiada wang diambil.')}</p>
        <div className="seg" role="group" aria-label={t('Checkout test','Ujian bayaran')}>
          {[false, true].map(mode => <button key={String(mode)} aria-pressed={bot === mode} disabled={!!busy}
            onClick={() => {
              setBot(mode)
              setResult(undefined)
              setSample(telemetry(10, duplicate?.min_hamming, mode))
            }}>
            <span className="contents">{mode && <Zap size={16}/>}</span>
            <span>{mode ? t('Simulate bot attack','Simulasikan serangan bot') : t('Normal donor','Penderma biasa')}</span>
          </button>)}
        </div>
        <button className="primary btn" disabled={!photo || !!busy || state.pending} onClick={() => run(false)}>
          <span>{busy === 'checkout' ? t('Checking…','Menyemak…') : t('Test checkout protection','Uji perlindungan bayaran')}</span>
        </button>
        <div className="contents">
          {result && <div role="status" className={'note verdict ' + (result.status === 'approved' ? 'clear' : 'caution')}>
            <b><span>{t(verdict(result.status, bot), result.status === 'challenged' ? 'Semakan diperlukan' : result.status === 'blocked'
              ? bot ? 'Disekat — serangan bot dihentikan' : 'Disekat — semak aktiviti terkini'
              : bot ? 'Diluluskan — bot terlepas' : 'Diluluskan — penderma biasa')}</span></b>
            <p><span>{t('Fraud risk: ','Risiko penipuan: ') + percent(result.fraud_score) + (workerMs ? ' · Edge Worker: ' + workerMs + ' ms' : '')}</span></p>
          </div>}
          <ErrorText message={error && !error.scan ? error.message : ''}/>
        </div>
        <small>{t('We also check recent activity. A repeated photo or many quick requests can flag a normal donor.','Kami juga menyemak aktiviti terkini. Foto berulang atau permintaan yang terlalu kerap boleh mencetuskan amaran.')}</small>
        <small><span>Model 4 · 100-tree LightGBM + 64-bit dHash (Cloudflare Edge)</span></small>
        <ErrorText message={modelError}/>
        <details className="signals">
          <summary><span>{t('Show 10 technical signals sent to AI','Lihat 10 isyarat teknikal yang dihantar kepada AI')}</span><ChevronDown size={16}/></summary>
          <div className="note stack mt-3">
            <div className="row"><span>{t('Browser estimate','Anggaran pelayar')}</span><b><span>{model ? percent(scoreFraud(sample, model).fraud_score) : '…'}</span></b></div>
            <dl translate="no">
              {Object.entries(sample).map(([name, v]) => <div key={name}>
                <dt><code><span>{name}</span></code></dt><dd><span>{v}</span></dd>
              </div>)}
            </dl>
            <small><span>{t('Under 35% is approved. From 35% to under 70% needs a check. At 70% or more, we block the pledge.','Bawah 35% diluluskan. 35% hingga kurang daripada 70% perlu disemak. 70% ke atas disekat.')}</span></small>
          </div>
        </details>
      </section>
    </div>
  </>
}
