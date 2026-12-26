import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { preview } from '../web/node_modules/vite/dist/node/index.js'

const require = createRequire(import.meta.url)
const contract = require('../contracts/model_contract.json')
const { Miniflare, convertV4MiniflareOptions } = createRequire(new URL('../worker/package.json', import.meta.url))('miniflare')
const gate = contract.models.model_0_pet_ood_gate
const gatePath = gate.artifact_path.replace('web/public','')
const gateWeights = await readFile(new URL('../' + gate.artifact_path, import.meta.url))
const vision = contract.models.model_1_vision_onnx
const twins = contract.models.model_2_rescue_twin_index
const catalog = require('../' + twins.metadata_path)
const index = await readFile(new URL('../' + twins.binary_path, import.meta.url))
const modelPath = vision.artifact_path.replace(/^web\/public\//, '/')
const weights = await readFile(new URL('../' + vision.artifact_path, import.meta.url))
const uploads = ['luna', 'sunny', 'tofu', 'biscuit', 'milo']

async function verifyVision(probe, mode) {
  const engine = mode === 'WebGPU integration' ? 'WebGPU' : 'WASM'
  const assets = []
  probe.on('request', r => assets.push(new URL(r.url()).pathname))
  await probe.addInitScript(mode => {
    // Each analyze() reads one 224 × 224 pixel buffer. Card rendering and
    // portrait decoding should never cause extra model inputs.
    window.modelInputs = 0
    const readPixels = CanvasRenderingContext2D.prototype.getImageData
    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      if (args[2] === 224 && args[3] === 224) window.modelInputs++
      return readPixels.apply(this, args)
    }
    if (mode === 'forced WASM') {
      Object.defineProperty(navigator, 'gpu', { value: undefined })
      return
    }
    window.adapterRequests = 0
    const requestAdapter = GPU.prototype.requestAdapter
    if (mode === 'WebGPU integration') {
      // Exercise the WebGPU provider on a CPU-only host. Override only the
      // reported metadata in this page, keeping actual inference and dispatch.
      Object.defineProperty(GPUAdapterInfo.prototype, 'isFallbackAdapter', { get: () => false })
      Object.defineProperty(GPUAdapterInfo.prototype, 'architecture', { get: () => 'test-gpu' })
      // This test targets the provider, independent of the adapter discovery
      // timeout already covered in the normal software-adapter and unit tests.
      requestAdapter.call(navigator.gpu).then(adapter => { window.readyAdapter = adapter })
    }
    GPU.prototype.requestAdapter = async function (...args) {
      window.adapterRequests++
      const adapter = window.adapterRequests === 1 && window.readyAdapter
        ? window.readyAdapter : await requestAdapter.apply(this, args)
      window.adapterName = adapter?.info?.architecture
      return adapter
    }
    window.dispatches = 0
    if (!window.GPUComputePassEncoder) return
    const proto = GPUComputePassEncoder.prototype
    const dispatch = proto.dispatchWorkgroups
    proto.dispatchWorkgroups = function (...args) {
      window.dispatches++
      return dispatch.apply(this, args)
    }
  }, mode)
  if (mode === 'WebGPU integration') {
    await probe.route('**/assets/index-*.js', async route => {
      await probe.waitForFunction(() => !!window.readyAdapter)
      await route.continue()
    })
  }
  const [response, gateFile, binary, metadata] = await Promise.all([
    probe.waitForResponse(origin + modelPath, { timeout: 120000 }),
    probe.waitForResponse(origin + gatePath, { timeout: 30000 }),
    probe.waitForResponse(origin + twins.binary_path.replace('web/public', ''), { timeout: 120000 }),
    probe.waitForResponse(origin + twins.metadata_path.replace('web/public', ''), { timeout: 120000 }),
    probe.goto(origin + '/?ref=browser#studio'),
  ])
  assert.equal(response.url(), origin + modelPath)
  assert.equal(response.status(), 200)
  assert.ok((await response.body()).equals(weights), 'Preview must serve the installed ONNX weights')
  assert.ok((await gateFile.body()).equals(gateWeights))
  assert.equal(index.length, 6144)
  assert.ok((await binary.body()).equals(index))
  assert.deepEqual(await metadata.json(), catalog)
  await probe.locator('.twin-name').first().waitFor({ timeout: 120000 })
  const read = async () => {
    await probe.getByRole('button', { name: 'Upload photo', exact: true }).waitFor({ timeout: 120000 })
    const sample = await probe.locator('.privacy [data-engine]').evaluate(el => ({
      gate: Number(document.querySelector('[data-gate]').dataset.gateMs),
      gateEngine: document.querySelector('[data-gate]').dataset.gate,
      species: el.dataset.species,
      engine: el.dataset.engine, run: Number(el.dataset.runMs), analysis: Number(el.dataset.analysisMs),
      score: parseInt(document.querySelector('.score-label strong').textContent, 10),
      dispatches: window.dispatches ?? 0,
    }))
    assert.equal(sample.gateEngine, engine)
    assert.ok(sample.gate > 0 && sample.gate <= sample.analysis)
    assert.equal(sample.engine, engine, 'Unexpected inference backend or demo fallback')
    assert.ok(sample.run > 0 && sample.run <= sample.analysis && Number.isFinite(sample.analysis))
    assert.ok(sample.score >= 1 && sample.score <= 100)
    assert.equal(await probe.getByRole('alert').count(), 0)
    return sample
  }

  const first = await read()
  const adapterRequests = await probe.evaluate(() => window.adapterRequests ?? 0)
  assert.equal(await probe.evaluate(() => window.modelInputs), 1, 'Catalog was re-embedded on startup')
  if (mode === 'forced WASM') {
    assert.equal(await probe.evaluate(() => typeof navigator.gpu), 'undefined')
  } else {
    await probe.waitForFunction(() => window.adapterName !== undefined)
    if (mode === 'SwiftShader') assert.match(await probe.evaluate(() => window.adapterName), /swiftshader/i)
  }
  if (engine === 'WebGPU') {
    assert.ok(first.dispatches > 0, 'No WebGPU computation observed')
  } else {
    assert.equal(first.dispatches, 0)
    assert.equal(adapterRequests, mode === 'forced WASM' ? 0 : 1)
    assert.ok(!assets.some(path => /ort\.webgpu|asyncify/.test(path)), 'Loaded the heavy WebGPU runtime')
  }
  await probe.getByRole('button', { name: 'Photo insights' }).click()
  const flags = await probe.locator('.flag-grid b').allTextContents()
  assert.equal(flags.length, vision.outputs.composition_logits.flag_names.length)
  assert.ok(flags.every(v => /^(100|[1-9]?\d)%$/.test(v)))
  await probe.getByRole('button', { name: 'Photo insights' }).click()

  const warm = []
  for (const pet of uploads) {
    await probe.locator('input[type=file]').first().setInputFiles('public/pets/' + pet + '.jpg')
    const sample = await read()
    const expected = pet === 'luna' ? 'Cat' : 'Dog'
    assert.equal(sample.species,expected,'Auto-species for ' + pet)
    assert.equal(await probe.getByRole('button',{name:expected,exact:true}).getAttribute('aria-pressed'),'true')
    if (engine === 'WebGPU') assert.ok(sample.dispatches > (warm.at(-1) ?? first).dispatches)
    warm.push(sample)
  }
  assert.equal(assets.filter(path => path === gatePath).length,1)
  const scores = warm.map(s => s.score)
  const counters = await probe.evaluate(() => [window.modelInputs, window.adapterRequests ?? 0])
  assert.deepEqual(counters, [uploads.length + 1, adapterRequests])
  if (engine === 'WASM') assert.equal(warm.at(-1).dispatches, 0)
  assert.equal(assets.filter(path => path === modelPath).length, 1)
  assert.equal(scores.at(-1), first.score)
  assert.ok(new Set(scores).size > 1, 'Uploaded photos must affect predictions')
  const median = metric => warm.map(s => s[metric]).sort((a,b) => a-b)[Math.floor(warm.length / 2)]
  console.log('PASS · ' + mode + ' · M0 first ' + first.gate.toFixed(1) + ' ms · warm median M0 ' + median('gate').toFixed(1) + ' ms · M1 ' + median('run').toFixed(1) + ' ms')
  console.log('PASS · ' + mode + ' → ' + engine + ' · ' + modelPath + ' · first analysis ' + first.analysis.toFixed(1)
    + ' ms (session.run ' + first.run.toFixed(1) + ' ms) · ' + warm.length + ' warm session.run samples ['
    + warm.map(s => s.run.toFixed(1)).join(', ') + '] ms · median ' + median('run').toFixed(1)
    + ' ms · warm analysis median ' + median('analysis').toFixed(1) + ' ms · scores ' + scores.join(', '))
  return scores
}

const web = fileURLToPath(new URL('../web/', import.meta.url))
process.chdir(web)
// Exercise the compiled Worker and its SQLite Durable Object. Bypass Vite's
// in-memory API adapter entirely, including during reloads.
const mf = new Miniflare(convertV4MiniflareOptions({
  cf: false, modules: true, script: await readFile(new URL('../worker/dist/index.js',import.meta.url),'utf8'),
  compatibilityDate:'2025-11-01', durableObjects: { LEDGER: { className: 'Ledger', useSQLite: true } },
}))
const worker = await mf.ready
const server = await preview({ configFile: false, preview: {
  host: '127.0.0.1', port: 0, proxy: { '/api': worker.origin },
} })
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const launchOpts = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }
const browser = await chromium.launch(launchOpts)
console.log('Chrome',browser.version(),'· local workerd + SQLite Durable Object')
const errors = []
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } })
page.setDefaultTimeout(15000)
const button = name => page.getByRole('button', { name, exact: true })
const visible = text => page.getByText(text).filter({visible:true}).first().waitFor({ state: 'visible' })
const card = page.locator('.stage .pawcard')

// Translate replaces text nodes with nested font elements. React's old text
// references are then detached, including any anchors used by insertBefore.
async function translateText(root) {
  const count = await root.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    const texts = []
    while (walker.nextNode()) {
      const node = walker.currentNode
      if (node.data.trim() && !node.parentElement.closest('font, svg, textarea, option, [translate=no]')) texts.push(node)
    }
    for (const text of texts) {
      const outer = document.createElement('font')
      const inner = document.createElement('font')
      inner.textContent = text.data
      outer.append(inner)
      text.replaceWith(outer)
    }
    return texts.length
  })
  assert.ok(count > 0, 'The test must replace real text nodes')
}

async function verifyTranslatedCheckout() {
  const dialog = page.getByRole('dialog')
  const note = dialog.locator('.note')
  await button('FPX').click()
  assert.match(await note.innerText(), /FPX/)
  for (const method of ['DuitNow QR', 'Stripe', 'FPX']) {
    await translateText(dialog)
    assert.ok(await note.locator('font font').count() > 0)
    await button(method).click()
    assert.deepEqual(errors, [])
    assert.ok(await dialog.isVisible())
    assert.equal(await button(method).getAttribute('aria-pressed'), 'true')
    assert.ok((await note.innerText()).includes(method))
    if (method === 'Stripe') assert.match(await note.innerText(), /Stripe Sandbox/)
    assert.equal(await note.locator('svg').count(), Number(method === 'DuitNow QR'))
    assert.ok(await button('Simulate RM 10 pledge').isEnabled())
  }
  assert.deepEqual(errors, [])
  console.log('PASS · translated checkout, FPX → DuitNow QR → Stripe → FPX, zero page errors')
}

async function verifyGate() {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 480
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0,0,640,480)
    ctx.fillStyle = 'black'
    ctx.font = 'bold 36px sans-serif'
    ctx.fillText('INVOICE #001 · RM 100',50,80)
    for (let i=0;i<10;i++) ctx.fillRect(50,130+28*i,480,2)
    return canvas.toDataURL().split(',')[1]
  })
  const upload = page.locator('input[type=file]').first()
  await upload.setInputFiles({ name:'invoice.png', mimeType:'image/png', buffer:Buffer.from(png,'base64') })
  await visible('No dog or cat detected')
  const probs = (await page.locator('[data-gate]').getAttribute('data-probs')).split(',').map(Number)
  assert.equal(probs.length,3)
  assert.ok(probs[0]+probs[1] < .25)
  assert.equal(await page.locator('[data-engine],.twin-name,.pawcard').count(),0)
  assert.ok(await button('Sponsor & unlock HD').isDisabled())
  await button('BM').click()
  await visible('Tiada anjing atau kucing dikesan')
  assert.equal(await page.locator('html').getAttribute('lang'),'ms')
  await button('EN').click()
  await upload.setInputFiles('public/pets/milo.jpg')
  await page.locator('[data-species=Dog]').waitFor()
  await page.locator('.twin-name').waitFor()
  console.log('PASS · non-pet rejected, EN/BM, auto-species, recovered with trained vision · invoice',probs)
}

async function verifyBoard() {
  await page.locator('nav a[href="#board"]').click()
  await visible('Finish-Line Care Board')
  await visible('2x CSR Match Active')
  await snap('board')
  await button('BM').click()
  await visible('Papan Sasaran Penjagaan')
  await visible('Padanan CSR 2x Aktif')
  await button('EN').click()
  const board = page.locator('.board')
  const state = board.getByRole('combobox',{name:'State',exact:true})
  await state.waitFor()
  assert.equal(await state.locator('option').count(),16)
  await state.selectOption('41326')
  for (const loc of await board.locator('.location').allTextContents()) assert.equal(loc,'Selangor')
  await board.getByRole('combobox',{name:'Region',exact:true}).selectOption('other_states')
  await board.getByRole('combobox',{name:'Species',exact:true}).selectOption('Cat')
  await board.getByRole('combobox',{name:'Milestone',exact:true}).selectOption('meals')
  const ids = await board.locator('article').evaluateAll(cards => cards.map(c => c.dataset.pet))
  assert.ok(ids.length && ids.every(id => catalog.some(p => p.pet_id === id && p.species === 'Cat' && p.region === 'other_states')))
  await button('Reset').click()
  const first = board.locator('article').first()
  const id = await first.getAttribute('data-pet')
  const goal = await first.getAttribute('data-milestone')
  await first.getByRole('button').click()
  const [post,get] = await Promise.all([
    page.waitForResponse(origin + '/api/v1/pledges/simulate'),page.waitForResponse(origin + '/api/v1/ledger/state'),
    button('Simulate RM 25 pledge').click(),
  ])
  const gift = await post.json()
  const ledger = await get.json()
  assert.equal(gift.status,'approved')
  assert.equal(gift.csr_match_myr,25)
  assert.ok(gift.allocations.length > 1 && gift.allocations[0].completed_now)
  assert.equal(gift.allocations[0].milestone_id,goal)
  assert.equal(gift.allocations[0].pet_id,id)
  assert.ok(ledger.pet_raised_myr[id] >= gift.allocations[0].applied_myr)
  await button('See updated board').click()
  await visible('Board re-ranked')
  await page.waitForFunction(old => document.querySelector('article')?.dataset.pet !== old,id)
  const next = await first.getAttribute('data-pet')
  await page.reload()
  await first.waitFor()
  assert.equal(await first.getAttribute('data-pet'),next)
  assert.notEqual(next,id)
  console.log('PASS · live pledge and SQLite ledger re-ranking across reload',id,'→',next)
}

async function verifyCSR() {
  await page.locator('nav a[href="#csr"]').click()
  await visible('CSR Matching Desk (B2B)')
  await page.getByLabel('Sponsor name').fill('Test Care Malaysia')
  const [response] = await Promise.all([page.waitForResponse(origin + '/api/v1/csr/allocate'),button('Optimize with MMAS').click()])
  const result = await response.json()
  assert.equal(result.status,'approved')
  assert.ok(result.lift_vs_static.extra_milestones > 0)
  await visible('Audited ESG/CSR Impact Certificate')
  assert.equal(Number(await page.locator('[data-lift]').getAttribute('data-lift')),result.lift_vs_static.extra_milestones)
  assert.equal(await page.locator('.comparison tbody tr').count(),6)
  assert.equal(result.mmas_plan.overfunded_myr,0)
  await snap('csr')
  for (const type of ['JSON','PNG']) {
    const [file] = await Promise.all([page.waitForEvent('download'),button('Download '+type).click()])
    const bytes = await readFile(await file.path())
    if (type === 'JSON') {
      const { campaign, result: payload, receipt_hash_sha256 } = JSON.parse(bytes)
      assert.equal(campaign.sponsor_name,'Test Care Malaysia')
      assert.equal(receipt_hash_sha256,result.receipt_hash_sha256)
      assert.equal(createHash('sha256').update(JSON.stringify({campaign,result:payload})).digest('hex'),receipt_hash_sha256)
    } else assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[1440,1240])
  }
  await button('BM').click()
  await visible('Sijil Impak ESG/CSR Beraudit')
  await button('EN').click()
  console.log('PASS · CSR positive lift, independently verified JSON and PNG exports · +' + result.lift_vs_static.extra_milestones)
}

async function verifyRecovery() {
  // Force a one-off React effect error in a separate page. The main flow
  // must never reach this screen, even with every checkout label replaced.
  const recovery = await browser.newPage()
  recovery.on('pageerror', e => errors.push(String(e)))
  try {
    await recovery.addInitScript(() => {
      Object.defineProperty(navigator, 'gpu', { value: undefined })
      const original = HTMLDialogElement.prototype.showModal
      HTMLDialogElement.prototype.showModal = function () {
        HTMLDialogElement.prototype.showModal = original
        throw new Error('Test recovery after a dialog failure')
      }
    })
    await recovery.goto(origin + '/#rescuer')
    const open = recovery.getByRole('button', { name: 'How it works' })
    await open.click()
    await recovery.getByRole('alert').getByRole('button', { name: 'Try again' }).click()
    await recovery.getByRole('heading', { name: 'Rescuer Widget' }).waitFor()
    await recovery.getByText('Care goal').waitFor()
    await open.click()
    await recovery.getByRole('dialog', { name: 'How TajaEkor works' }).waitFor()
    assert.deepEqual(errors, [])
    console.log('PASS · friendly recovery and working tab after a forced dialog failure')
  } finally { await recovery.close() }
}

async function verifyCatalog() {
  const visitedStates = new Set()
  const portraits = new Set()
  const inputs = await page.evaluate(() => window.modelInputs)
  for (const species of ['Cat', 'Dog']) {
    await button(species).click()
    await button('Change twin').click()
    const pets = catalog.filter(p => p.species === species)
    const choices = page.locator('dialog .choice img')
    const filter = page.getByLabel('Filter by state')
    const states = contract.malaysia_states.filter(s => pets.some(p => p.state_id === s.id))
    assert.deepEqual(await filter.locator('option').allTextContents(), ['All states', ...states.map(s => s.name)])
    const images = await choices.evaluateAll(list => Promise.all(list.map(async img => {
      await img.decode()
      return { src: img.getAttribute('src'), width: img.naturalWidth, height: img.naturalHeight }
    })))
    assert.equal(images.length, 24)
    for (const { src, width, height } of images) {
      assert.ok(width > 0 && height > 0, src)
      portraits.add(src)
    }
    for (const state of states) {
      await filter.selectOption(String(state.id))
      const expected = pets.filter(p => p.state_id === state.id).map(p => '/pets/' + p.avatar_svg_seed + '.jpg')
      const actual = await choices.evaluateAll(list => list.map(img => img.getAttribute('src')))
      assert.deepEqual(actual.sort(), expected.sort(), species + ' · ' + state.name)
      visitedStates.add(state.id)
    }
    await button('Close').click()
  }
  assert.equal(visitedStates.size, 15)
  assert.equal(portraits.size, 48)
  assert.equal(await page.evaluate(() => window.modelInputs), inputs)
  console.log('PASS · 48 decoded portraits, 6,144-byte INT8 index, 15 state filters, zero re-embedding')
}

async function openTrainedTab(name, spec) {
  const url = origin + spec.artifact_path.replace(/^web\/public\//, '/')
  const [model] = await Promise.all([
    page.waitForResponse(url),
    page.getByRole('link', { name }).click(),
  ])
  assert.equal(model.status(), 200)
  assert.equal((await model.json()).demo, false)
}
async function verifyPledge(action, expected) {
  const [response] = await Promise.all([
    page.waitForResponse(origin + contract.worker_api.endpoints[0].path),
    button(action).click(),
  ])
  assert.equal(response.status(), 200)
  const { status, fraud_score } = await response.json()
  assert.equal(status, expected)
  if (action === 'Test checkout protection') {
    const sent = response.request().postDataJSON().telemetry
    const shown = await page.locator('.signals dl > div').evaluateAll(rows =>
      Object.fromEntries(rows.map(row => [row.querySelector('dt').textContent, Number(row.querySelector('dd').textContent)])))
    assert.deepEqual(Object.keys(shown), contract.models.model_4_fraud_shield.feature_order)
    assert.deepEqual(shown, sent)
  }
  const thresholds = contract.models.model_4_fraud_shield.thresholds
  assert.ok(expected === 'approved' ? fraud_score < thresholds.allow_lt : fraud_score >= thresholds.block_gte)
  return fraud_score
}
// Sample the actual pixels after the decoded twin photo and paper have painted.
async function verifyEdition(unlocked) {
  await page.waitForFunction(hd => {
    const canvas = document.querySelector('.stage .pawcard')
    if (canvas?.width !== 960) return false
    const ctx = canvas.getContext('2d')
    const color = (x,y) => Array.from(ctx.getImageData(Math.floor(x*8/9),Math.floor(y*8/9),1,1).data)
      .slice(0,3).join(',')
    const ribbon = color(395,40)
    return (hd ? ribbon !== '30,63,53' : ribbon === '30,63,53') &&
      color(190,1155) === '30,63,53' && color(943,1155) === '182,139,70' && color(994,1155) === '184,90,58'
  }, unlocked)
}
const snap = async name => {
  if (process.env.PAW_SCREENSHOTS) await page.screenshot({
    path: fileURLToPath(new URL('node_modules/.tmp/taja-' + name + '.png', import.meta.url)), fullPage: true })
}
function monitor(probe) {
  probe.on('pageerror', e => errors.push(String(e)))
  probe.on('console', msg => {
    if (msg.type() !== 'error') return
    // Emscripten routes ORT's native stderr to console.error even for this startup warning.
    if (/\[W:onnxruntime:Default, cpuid_info\.cc:\d+ LogEarlyWarning\] Unknown CPU vendor/.test(msg.text())) {
      console.warn('ORT warning · browser WASM cannot identify the host CPU vendor')
    } else errors.push(msg.text())
  })
  probe.on('request', req => {
    if (req.url().startsWith('http') && !req.url().startsWith(origin + '/')) errors.push('External request ' + req.url())
    if (req.method() === 'POST') {
      const data = req.postData() ?? ''
      if (!req.url().startsWith(origin + '/api/v1/') || data.length > 4000 || data.includes('gentle') ||
          !req.headers()['content-type']?.startsWith('application/json')) errors.push('Unexpected payload')
    }
  })
}
monitor(page)

try {
  const wasmScores = await verifyVision(page, 'forced WASM')
  await verifyGate()
  await translateText(page.locator('main'))
  await button('How it works').click()
  const about = page.getByRole('dialog')
  await about.getByText('How the AI works').click()
  for (const text of ['trained ONNX models', 'trained LightGBM model', 'demo profiles are fictional', 'payments are simulated']) {
    await about.getByText(text).waitFor()
  }
  await button('Close').click()
  await verifyEdition(false)
  assert.match(await card.getAttribute('aria-label'), /Milo with [^,]+, [^,]+, Pawpularity/)
  await button('AI attention').click()
  assert.equal(await button('AI attention').getAttribute('aria-pressed'), 'true')
  await button('AI attention').click()
  await verifyCatalog()
  await snap('studio')
  await button('Photo insights').click()
  assert.equal(await page.locator('.flag-grid > div').count(), 12)
  await button('Photo insights').click()
  await button('BM').click()
  await page.locator('canvas[aria-label*="Sijil untuk"]').waitFor()
  await button('EN').click()
  await page.getByLabel('Pet name').fill('Olive')
  await page.locator('input[type=file]').first().setInputFiles('public/pets/luna.jpg')
  await button('Upload photo').waitFor()
  assert.equal(await page.locator('[data-engine]').getAttribute('data-engine'), 'WASM')
  await button('Cat').click()
  await page.locator('canvas[aria-label*="Olive"]').waitFor()
  await button('Change twin').click()
  await page.getByLabel('Filter by state').selectOption({ label: 'Kuala Lumpur' })
  await page.getByRole('button', { name: /Luna ·/ }).click()
  await button('Rose').click()
  await button('Smart crop').click()
  await button('RM 25').click()
  assert.match(await card.getAttribute('aria-label'), /Olive with Luna, Kuala Lumpur.*RM 25 Vaccination & Deworming Share/)
  await button('Enlarge preview').click()
  await page.locator('dialog .pawcard[width="960"]').waitFor()
  await button('Close').click()
  await button('Sponsor & unlock HD').click()
  await button('Simulate RM 25 pledge').waitFor()
  await page.getByRole('button', { name: /Spay \/ Neuter TNR Share/ }).click()
  await button('Simulate RM 50 pledge').waitFor()
  assert.match(await card.getAttribute('aria-label'), /RM 50 Spay \/ Neuter TNR Share, Free Preview/)
  await page.getByRole('button', { name: /Shelter Meals Pack/ }).click()
  await verifyTranslatedCheckout()
  await snap('checkout')
  // Luna needs RM 35. RM 22.50 net + RM 25 match finishes her vaccine.
  await page.getByRole('button',{name:/Vaccination & Deworming Share/}).click()
  await page.evaluate(() => {
    window.certificateLines = []
    const write = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text,...args) {
      if (this.canvas.width === 1080) window.certificateLines.push(text)
      return write.call(this,text,...args)
    }
  })
  await verifyPledge('Simulate RM 25 pledge', 'approved')
  await visible('HD certificate unlocked')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button',{name:'Download HD certificate'}).click()])
  const png = await readFile(await download.path())
  assert.match(download.suggestedFilename(), /TajaEkor-Olive-RM25\.png$/)
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1350])
  const lines = await page.evaluate(() => window.certificateLines.join('|'))
  for (const key of ['Milestone Completion Certificate','Core Vaccination Dose','CSR match RM 25','90%','8%','2%']) {
    assert.ok(lines.includes(key),key)
  }
  await button('Close').click()
  await verifyEdition(true)
  assert.match(await card.getAttribute('aria-label'), /RM 25 Vaccination & Deworming Share, Unlocked HD/)
  await button('BM').click()
  await Promise.all([page.waitForEvent('download'),button('Muat turun sijil HD').click()])
  const ms = await page.evaluate(() => window.certificateLines.join('|'))
  assert.match(ms,/Sijil Pencapaian Sasaran Penjagaan/)
  assert.match(ms,/Dos Vaksin Teras/)
  assert.match(ms,/Padanan CSR RM 25/)
  await button('EN').click()
  await button('RM 50').click()
  await verifyEdition(false)
  await button('Sponsor & unlock HD').waitFor()
  await button('RM 25').click()
  await verifyEdition(true)
  await button('Download HD certificate').waitFor()
  await button('Impact & AI').click()
  await page.getByRole('dialog').locator('.big-value').getByText('RM 25', { exact: true }).waitFor()
  await page.getByRole('dialog').getByText('M0 · EdgeNeXt XX-Small · ONNX').waitFor()
  await page.getByRole('dialog').getByText('Unit economics calculator').waitFor()
  await button('Close').click()
  console.log('PASS · fresh upload, twin search, preview, sandbox, HD export, impact')

  await verifyBoard()
  await verifyCSR()
  await openTrainedTab('Rescuer Widget', contract.models.model_3_adoption_risk_lgbm)
  await visible('Care goal')
  await visible('For shelter staff')
  await button('BM').click()
  await visible('Petua iklan')
  await visible('Bajet penjagaan')
  await button('EN').click()
  await translateText(page.locator('.two-col:visible'))
  await button('For developers: Embed code').click()
  await visible('PetFinder.my developers paste this one line')
  assert.ok((await page.locator('dialog code').innerText()).includes('/widget.js'))
  await button('Close').click()
  assert.equal(await page.locator('.tips li').count(), 3)
  await page.getByText('How the AI scored this draft').click()
  await visible('before isotonic calibration · WASM')
  await page.getByText('How the AI scored this draft').click()
  const risk = await page.locator('.big-value').textContent()
  await page.getByRole('combobox',{name:'Health',exact:true}).selectOption({ label: 'Serious injury' })
  await visible('Vet care')
  await page.getByLabel('Age in months').fill('84')
  assert.notEqual(await page.locator('.big-value').textContent(), risk)
  await page.locator('input[type=file]').last().setInputFiles('public/pets/tofu.jpg')
  await button('Upload photo').waitFor()
  await page.getByLabel('Listing name').fill('Tofu')
  await button('Preview demo card (not published)').click()
  await page.getByRole('dialog').getByText('Tofu', { exact: true }).waitFor()
  await button('Close').click()
  await snap('rescuer')
  await openTrainedTab('Fraud Shield', contract.models.model_4_fraud_shield)
  await button('BM').click()
  await visible('1. Semakan foto curi')
  await button('EN').click()
  await visible('1. Stolen photo check')
  await visible('2. Bot & referral spam check')
  const signals = page.locator('.signals')
  assert.equal(await signals.locator('dl').isVisible(), false)
  await translateText(page.locator('.two-col:visible'))
  // Check both profiles before a duplicate can influence the Worker's score.
  await button('Normal donor').click()
  await verifyPledge('Test checkout protection', 'approved')
  await visible('Approved — normal donor')
  await translateText(page.locator('.two-col:visible'))
  await button('Simulate bot attack').click()
  const blockedScore = await verifyPledge('Test checkout protection', 'blocked')
  await visible('Blocked — bot attack stopped')
  await signals.getByText('Show 10 technical signals sent to AI').click()
  assert.ok(await signals.locator('dl').isVisible())
  const estimate = page.locator('.row').filter({ hasText: 'Browser estimate' }).locator('b')
  assert.equal(await estimate.textContent(), Math.round(blockedScore * 100) + '%')
  await button('Check for duplicates').click()
  await visible('Original photo — no duplicate found')
  await translateText(page.locator('.two-col:visible'))
  await button('Check for duplicates').click()
  await visible('Duplicate photo alert — matches an earlier upload')
  await visible('64-bit dHash distance: 0')
  await snap('shield')
  console.log('PASS · widget edits, dHash resubmission, simulated bot block')
  for (const lang of ['BM','EN']) for (const width of [320, 390, 768, 840, 1024]) {
    await button(lang).click()
    await page.setViewportSize({ width, height: 840 })
    for (const id of ['board','studio','csr','rescuer','shield']) {
      await page.locator('nav a[href="#' + id + '"]').click()
      await page.locator('nav a[href="#' + id + '"][aria-current]').waitFor()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert.equal(overflow, 0, id + ' has horizontal overflow at ' + width)
    }
  }
  await page.setContent('<body><script src="' + origin + '/widget.js"></script></body>')
  await page.frameLocator('iframe').getByText('Care goal').waitFor()
  console.log('PASS · mobile layouts and drop-in iframe')
  await verifyRecovery()

  const gpu = await chromium.launch({ ...launchOpts, args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] })
  try {
    for (const mode of ['SwiftShader', 'WebGPU integration']) {
      const probe = await gpu.newPage()
      monitor(probe)
      await probe.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort())
      const scores = await verifyVision(probe, mode)
      if (mode === 'SwiftShader') assert.deepEqual(scores, wasmScores)
      else scores.forEach((score, i) => assert.ok(Math.abs(score - wasmScores[i]) <= 1, 'WebGPU score mismatch for ' + uploads[i]))
      await probe.close()
    }
  } finally { await gpu.close() }
  assert.deepEqual(errors, [])
  console.log('PASS · zero page errors, external requests or demo fallbacks')
} catch (error) {
  console.log(errors, await page.locator('body').innerText().catch(() => ''))
  throw error
} finally {
  await browser.close()
  await server.close()
  await mf.dispose()
}
