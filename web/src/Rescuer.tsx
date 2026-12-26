import { useEffect, useState } from 'react'
import { ChevronDown, Clipboard, Code2, Eye, Lightbulb, MapPin, PawPrint, Stethoscope } from 'lucide-react'
import { evaluate, type Listing } from './core/adoption'
import { useLanguage } from './language'
import { adoption, states, percent, usd } from './core/contract'
import { Detection, ErrorText, Portrait, UploadButton, usePhoto, useModel, Modal } from './components'

export const description = 'Biscuit is a gentle, playful companion who loves walks and quiet evenings. Ready to meet a family in Selangor.'
export const example: Listing = {
  Type: 1, Age: 18, Breed1: 307, Breed2: 0, Gender: 1, Color1: 2, Color2: 0, Color3: 0,
  MaturitySize: 2, FurLength: 2, Vaccinated: 2, Dewormed: 1, Sterilized: 2, Health: 1,
  Quantity: 1, Fee: 0, State: 41326, VideoAmt: 0, PhotoAmt: 1, description,
}

const labels: Record<string,string> = {
  Species:'Spesies', Dog:'Anjing', Cat:'Kucing', 'Age in months':'Umur dalam bulan', Gender:'Jantina',
  Male:'Jantan',Female:'Betina',Mixed:'Campuran', Vaccinated:'Divaksin',Dewormed:'Diberi ubat cacing',
  Sterilized:'Dimandulkan', Health:'Kesihatan', Healthy:'Sihat','Minor injury':'Cedera ringan','Serious injury':'Cedera parah',
  Photos:'Foto','Adoption fee (RM)':'Fi pengambilan (RM)','Pet count':'Bilangan haiwan','Adult size':'Saiz dewasa',
  Small:'Kecil',Medium:'Sederhana',Large:'Besar','Extra large':'Sangat besar','Coat length':'Panjang bulu',
  Short:'Pendek',Long:'Panjang',Videos:'Video','Secondary breed ID':'ID baka kedua','Primary color ID':'ID warna utama',
  'Second color ID':'ID warna kedua','Third color ID':'ID warna ketiga',Food:'Makanan',Vaccination:'Vaksinasi',
  Deworming:'Ubat cacing',Sterilization:'Pemandulan','Vet care':'Rawatan veterinar',
  'Listed as pending':'Belum selesai','Unknown history · confirm first':'Sejarah tidak diketahui · sahkan dahulu',
  LOW:'RENDAH',MODERATE:'SEDERHANA',HIGH:'TINGGI',
}
const tipsMs: Record<string,string> = {
  Type:'Nyatakan sama ada haiwan ini mesra dengan kucing atau anjing.',
  Age:'Terangkan keperluan bermain, berehat dan bersenam setiap hari.',
  Breed1:'Terangkan saiz dan tabiatnya. Nyatakan baka jika pasti.',
  Breed2:'Nyatakan jika anda kurang pasti tentang baka campurannya.',
  Gender:'Semak jantina setiap haiwan.', Color1:'Ambil foto di bawah cahaya siang untuk menunjukkan warna bulu sebenar.',
  Color2:'Tunjukkan corak bulu dengan foto sisi yang jelas.', Color3:'Nyatakan tanda khas yang mudah dikenali.',
  MaturitySize:'Beritahu keluarga saiz haiwan apabila dewasa.',FurLength:'Nyatakan kekerapan bulunya perlu disikat.',
  Vaccinated:'Senaraikan vaksin yang diterima dan tarikh dos seterusnya.', Dewormed:'Masukkan tarikh terakhir ubat cacing diberikan jika tahu.',
  Sterilized:'Nyatakan sama ada haiwan ini telah dimandulkan.',Health:'Senaraikan rawatan yang diperlukan dan tarikh pemeriksaan seterusnya.',
  Quantity:'Nyatakan jika haiwan ini perlu tinggal bersama.', Fee:'Jelaskan apa yang termasuk dalam fi pengambilan.',
  State:'Beritahu lokasi dan cara membuat janji temu.', VideoAmt:'Tambah video pendek ketika haiwan bermain atau berehat.',
  PhotoAmt:'Tunjukkan muka, seluruh badan dan aktiviti kegemarannya.',desc_char_len:'Mulakan dengan keistimewaan haiwan ini.',
  desc_word_count:'Terangkan tabiatnya, rumah yang sesuai dan cara mengatur lawatan.',
  desc_sentiment_score:'Kongsi cerita yang mesra dan jujur.',desc_sentiment_magnitude:'Beri contoh reaksinya terhadap orang baharu.',
  is_free:'Nyatakan kos yang perlu ditanggung oleh keluarga baharu.',is_mixed_breed:'Kongsi latar belakang haiwan ini.',
  medical_unmet_count:'Senaraikan rawatan yang diterima dan yang masih diperlukan.',
  pawpularity_est:'Ambil foto pada paras mata dalam cahaya lembut.',eyes_prob:'Pilih foto yang jelas menunjukkan mata.',
  blur_prob:'Pastikan kamera stabil dan cuba lagi di tempat terang.',face_prob:'Gunakan foto yang jelas menunjukkan seluruh muka.',
}
const breeds = {
  dog: [{ id: 109, name: 'Golden Retriever' }, { id: 141, name: 'Labrador Retriever' }],
  cat: [{ id: 266, name: 'Domestic Short Hair' }, { id: 285, name: 'Persian' }],
}

export function Rescuer({ embed = false }: { embed?: boolean }) {
  const { t, lang } = useLanguage()
  const tr = (key: string) => t(key, labels[key] ?? key)
  const careAnswers = lang === 'ms' ? ['Ya','Tidak','Tidak pasti'] : ['Yes','No','Not sure']
  const state = usePhoto('/pets/biscuit.jpg')
  const { model, error } = useModel(adoption)
  const [form, setForm] = useState(example)
  const [name, setName] = useState('Biscuit')
  const [preview, setPreview] = useState(false)
  const [code, setCode] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!state.photo) return
    const Type = state.photo.species === 'Dog' ? 1 : 2
    setForm(current => current.Type === Type ? current : { ...current, Type, Breed1: Type === 1 ? 307 : 266, Breed2: 0 })
  }, [state.photo])
  const snippet = '<script src="' + location.origin + '/widget.js" data-lang="' + lang + '" defer></script>'
  const result = state.photo && model && evaluate(form, state.photo, model)
  const total = result?.itemized_care_goal_myr.reduce((sum, item) => sum + item.amount_myr, 0) ?? 0
  useEffect(() => {
    if (!embed) return
    const observer = new ResizeObserver(() => {
      window.parent.postMessage({ type: 'tajaekor-height', height: document.body.offsetHeight }, '*')
    })
    observer.observe(document.body)
    return () => observer.disconnect()
  }, [embed])
  function field(key: Exclude<keyof Listing, 'description'>, label: string, options?: string[], min = 0, max = 10000) {
    const change = (v: number) => setForm(current => key === 'Type'
      ? { ...current, Type: v, Breed1: v === 1 ? 307 : 266, Breed2: 0 }
      : { ...current, [key]: v })
    return <label key={key}><span>{tr(label)}</span>
      {options ? <select value={form[key]} onChange={e => change(+e.target.value)}>
        {options.map((o, i) => <option key={o} value={i + 1}>{tr(o)}</option>)}</select>
        : <input type="number" value={form[key]} min={min} max={max} onFocus={e => e.target.select()}
          onChange={e => change(Math.min(max, Math.max(min, Math.trunc(+e.target.value))))}/>}
    </label>
  }
  return <div className={embed ? 'embedded' : ''}>
    <p className="tab-intro">{t('For shelter staff: test any draft listing before posting. AI checks if this pet may wait more than 100 days for a home, estimates care costs and gives 3 simple tips.','Untuk petugas pusat perlindungan, semak draf iklan sebelum disiarkan. AI menganggar kemungkinan haiwan menunggu lebih 100 hari, mengira kos penjagaan dan memberi 3 petua.')}</p>
    <div className="row listing-bar">
      <div><strong>PetFinder.my</strong><span>{t(' / Adoption listing / ',' / Iklan pengambilan / ') + (name.trim() || t('New pet','Haiwan baharu'))}</span><small>{t('Demo profile','Profil demo')}</small></div>
      <div className="contents">{!embed && <button className="btn secondary" onClick={() => setCode(true)}>
        <Code2 size={17}/><span>{t('For developers: Embed code','Untuk pembangun: Kod benam')}</span>
      </button>}</div>
    </div>
    <div className="two-col">
      <section className="panel">
        <div className="row mb-5 flex-wrap"><h2><PawPrint/><span>{t('Listing details','Butiran iklan')}</span></h2><UploadButton state={state}/></div>
        <ErrorText message={state.error}/><Detection state={state}/>
        <div className="pet-form mb-5">
          <Portrait photo={state.photo}/>
          <div className="fields">
            {field('Type', 'Species', ['Dog','Cat'])}
            {field('Age', 'Age in months', undefined, 0, 600)}
          </div>
        </div>
        <div className="form-grid">
          <label><span>{t('Listing name','Nama dalam iklan')}</span><input maxLength={24} value={name} onChange={e => setName(e.target.value)}/></label>
          {field('Gender','Gender',['Male','Female','Mixed'])}
          <label><span>{t('Breed','Baka')}</span><select value={form.Breed1} onChange={e => setForm({ ...form, Breed1: +e.target.value })}>
            <option value={307}>{t('Mixed breed','Baka campuran')}</option><option value={0}>{t('Unspecified','Tidak dinyatakan')}</option>
            {(form.Type === 1 ? breeds.dog : breeds.cat).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select></label>
          <label><span>{t('State','Negeri')}</span><select value={form.State} onChange={e => setForm({ ...form, State: +e.target.value })}>
            {states.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
          {field('Vaccinated','Vaccinated',careAnswers)}
          {field('Dewormed','Dewormed',careAnswers)}
          {field('Sterilized','Sterilized',careAnswers)}
          {field('Health','Health',['Healthy','Minor injury','Serious injury'])}
          {field('PhotoAmt','Photos',undefined,1,30)}
          {field('Fee','Adoption fee (RM)')}
        </div>
        <label className="mt-4"><span>{t('Description','Penerangan')}</span><textarea rows={3} maxLength={5000} value={form.description}
          onChange={e => setForm({ ...form, description: e.target.value })}/></label>
        <details><summary><span>{t('More listing fields','Maklumat tambahan')}</span><ChevronDown size={16}/></summary>
          <div className="form-grid mt-3">
            {field('Quantity','Pet count',undefined,1,50)}
            {field('MaturitySize','Adult size',['Small','Medium','Large','Extra large'])}
            {field('FurLength','Coat length',['Short','Medium','Long'])}
            {field('VideoAmt','Videos')}
            {field('Breed2','Secondary breed ID')}
            {field('Color1','Primary color ID',undefined,1,7)}
            {field('Color2','Second color ID',undefined,0,7)}
            {field('Color3','Third color ID',undefined,0,7)}
          </div>
        </details>
        <button className="btn secondary w-full mt-5" onClick={() => setPreview(true)}>
          <Eye size={17}/><span>{t('Preview demo card (not published)','Pratonton kad demo (tidak disiarkan)')}</span>
        </button>
      </section>
      <div className="stack">
        <ErrorText message={error}/>
        {result && <div className="stack">
          <section className="panel stack">
            <h2>{t('Adoption outlook','Prospek pengambilan')}</h2>
            <p>{t('What is the chance this pet will still need a home after 100 days?','Berapa besar kemungkinan haiwan ini masih memerlukan keluarga selepas 100 hari?')}</p>
            <div className="row"><strong className="big-value"><span>{percent(result.calibrated_prob_p4)}</span></strong>
              <span className="badge">{t(result.risk_tier + ' RISK', 'RISIKO ' + tr(result.risk_tier))}</span></div>
            <div className="meter"><div style={{ width: percent(result.calibrated_prob_p4) }}/></div>
            <small>{t('This is an estimate. Try editing the listing to see how it changes.','Ini anggaran sahaja. Ubah iklan untuk melihat kesannya.')}</small>
            <small><span>{t('Model 3 · 160-tree LightGBM + Isotonic + exact TreeSHAP (in browser)','Model 3 · LightGBM + isotonik + TreeSHAP dalam pelayar')}</span></small>
            <small><span>{t('Calibration · ','Penentukuran · ') + (result.calibration_region === 'global' ? 'Global' :
              result.calibration_region === 'klang_valley' ? t('Klang Valley','Lembah Klang') : t('Outside Klang Valley','Luar Lembah Klang'))}</span></small>
          </section>
          <section className="panel stack">
            <h2><Stethoscope/><span>{t('Care budget','Bajet penjagaan')}</span></h2>
            {result.itemized_care_goal_myr.map(item => <div className="row item" key={item.item}>
              <div><b><span>{tr(item.item)}</span></b><small><span>{tr(item.reason).replace(' days at RM ',t(' days at RM ',' hari pada kadar RM ')).replace(' per month',t(' per month',' sebulan'))}</span></small></div>
              <div className="text-right shrink-0"><span>{'RM ' + item.amount_myr}</span>
                <small><span>{'US$ ' + usd(item.amount_myr)}</span></small></div>
            </div>)}
            <div className="row"><h3>{t('Care goal','Sasaran penjagaan')}</h3><b><span>{'RM ' + total + ' · US$ ' + usd(total)}</span></b></div>
            <small>{t('These costs are for one pet. We include more food if the pet may wait longer.','Kos untuk seekor haiwan. Anggaran makanan bertambah jika tempoh menunggu lebih lama.')}</small>
          </section>
          <section className="panel stack">
            <h2><Lightbulb/><span>{t('Listing tips','Petua iklan')}</span></h2>
            <ol className="tips stack">
              {result.top_risk_factors.map(f => <li key={f.feature}><p><span>{t(f.action_tip,tipsMs[f.feature])}</span></p></li>)}
            </ol>
            <details>
              <summary><span>{t('How the AI scored this draft','Cara AI menilai draf ini')}</span><ChevronDown size={16}/></summary>
              <div className="stack mt-3">
                <small><span>{percent(result.raw_prob_p4) + t(' before isotonic calibration · ',' sebelum penentukuran isotonik · ') + state.photo?.engine}</span></small>
                <p>{t('Positive numbers raise the estimated risk. The scores cannot tell us what caused a long wait.','Nilai positif meningkatkan anggaran risiko. Skor tidak menjelaskan punca menunggu lama.')}</p>
                {result.top_risk_factors.map(f => <div key={f.feature} className="row">
                  <code translate="no"><span>{f.feature}</span></code>
                  <b className="violet"><span>{(f.contribution > 0 ? '+' : '') + f.contribution.toFixed(2)}</span></b>
                </div>)}
                <small>{t('Values are in log-odds before calibration.','Nilai dalam log odds sebelum penentukuran.')}</small>
              </div>
            </details>
          </section>
        </div>}
      </div>
    </div>
    <div className="contents">
      {preview && <Modal title={t('PetFinder.my · Demo listing','PetFinder.my · Iklan demo')} close={() => setPreview(false)}>
        <div className="stack">
          <Portrait photo={state.photo}/>
          <div className="row"><h2 className="break-all"><span>{name.trim() || t('New pet','Haiwan baharu')}</span></h2><span className="match shrink-0">{t('For adoption','Mencari keluarga')}</span></div>
          <div className="flex items-center gap-1"><MapPin size={16}/><span>{states.find(s => s.id === form.State)?.name + ', Malaysia'}</span></div>
          <p className="note">{[tr(form.Type === 1 ? 'Dog' : 'Cat'), form.Age + t(' months',' bulan'), tr(['Male','Female','Mixed'][form.Gender - 1]),
            form.Fee ? 'RM ' + form.Fee : t('No fee','Percuma')].join(' · ')}</p>
          <p className="whitespace-pre-wrap break-words">{form.description}</p>
          <div className="row"><b>{t('Vaccinated','Divaksin')}</b><span>{careAnswers[form.Vaccinated - 1]}</span></div>
          <div className="row"><b>{t('Dewormed','Diberi ubat cacing')}</b><span>{careAnswers[form.Dewormed - 1]}</span></div>
          <div className="row"><b>{t('Sterilized','Dimandulkan')}</b><span>{careAnswers[form.Sterilized - 1]}</span></div>
          <small>{t('This is a preview. Nothing will be published.','Ini pratonton sahaja. Tiada apa-apa akan disiarkan.')}</small>
        </div>
      </Modal>}
      {code && <Modal title={t('For developers: Embed code','Untuk pembangun: Kod benam')} close={() => setCode(false)}>
        <div className="stack">
          <p>{t('PetFinder.my developers paste this one line into their website to add this helper box automatically.','Pembangun PetFinder.my boleh menampal satu baris ini pada laman mereka untuk menambah widget secara automatik.')}</p>
          <code className="note break-all" translate="no"><span>{snippet}</span></code>
          <button className="primary btn" onClick={async () => {
            try { await navigator.clipboard.writeText(snippet); setCopied(true) } catch { setCopied(false) }
          }}><Clipboard size={16}/><span>{copied ? t('Copied','Disalin') : t('Copy embed code','Salin kod benam')}</span></button>
          <a className="link" target="_blank" rel="noreferrer" href={'/?embed=rescuer&lang=' + lang}>{t('Open the helper on its own','Buka widget secara berasingan')}</a>
        </div>
      </Modal>}
    </div>
  </div>
}
