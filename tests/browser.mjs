import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { preview } from '../web/node_modules/vite/dist/node/index.js'

const require = createRequire(import.meta.url)
const contract = require('../contracts/model_contract.json')
const vision = contract.models.model_1_vision_onnx
const modelPath = vision.artifact_path.replace(/^web\/public\//, '/')
const weights = await readFile(new URL('../' + vision.artifact_path, import.meta.url))
const uploads = ['luna', 'sunny', 'tofu', 'biscuit', 'milo']

async function verifyVision(probe, engine) {
  // Observe actual GPU work as well as the app's engine label. A successful
  // session on the wrong provider must fail this test.
  await probe.addInitScript(useGPU => {
    if (!useGPU) {
      Object.defineProperty(navigator, 'gpu', { value: undefined })
      return
    }
    window.dispatches = 0
    if (!window.GPUComputePassEncoder) return
    const proto = GPUComputePassEncoder.prototype
    const dispatch = proto.dispatchWorkgroups
    proto.dispatchWorkgroups = function (...args) {
      window.dispatches++
      return dispatch.apply(this, args)
    }
  }, engine === 'WebGPU')
  const [response] = await Promise.all([
    probe.waitForResponse(r => r.url().endsWith('.onnx'), { timeout: 30000 }),
    probe.goto(origin + '/?ref=browser'),
  ])
  assert.equal(response.url(), origin + modelPath)
  assert.equal(response.status(), 200)
  assert.ok((await response.body()).equals(weights), 'Preview must serve the installed ONNX weights')
  const read = async () => {
    await probe.getByRole('button', { name: 'Upload photo', exact: true }).waitFor({ timeout: 120000 })
    const sample = await probe.locator('.privacy [data-engine]').evaluate(el => ({
      engine: el.dataset.engine, run: Number(el.dataset.runMs), analysis: Number(el.dataset.analysisMs),
      score: parseInt(document.querySelector('.score-label strong').textContent, 10),
      dispatches: window.dispatches ?? 0,
    }))
    assert.equal(sample.engine, engine, 'Unexpected inference backend or demo fallback')
    assert.ok(sample.run > 0 && sample.run <= sample.analysis && Number.isFinite(sample.analysis))
    assert.ok(sample.score >= 1 && sample.score <= 100)
    assert.equal(await probe.getByRole('alert').count(), 0)
    return sample
  }

  const first = await read()
  if (engine === 'WebGPU') {
    assert.ok(first.dispatches > 0, 'No WebGPU computation observed')
    const adapter = await probe.evaluate(async () => (await navigator.gpu.requestAdapter())?.info.architecture)
    console.log('WebGPU adapter ·', adapter)
  } else assert.equal(await probe.evaluate(() => typeof navigator.gpu), 'undefined')
  await probe.getByRole('button', { name: 'Photo insights' }).click()
  const flags = await probe.locator('.flag-grid b').allTextContents()
  assert.equal(flags.length, vision.outputs.composition_logits.flag_names.length)
  assert.ok(flags.every(v => /^(100|[1-9]?\d)%$/.test(v)))
  await probe.getByRole('button', { name: 'Photo insights' }).click()

  const warm = []
  for (const pet of uploads) {
    await probe.locator('input[type=file]').first().setInputFiles('public/pets/' + pet + '.jpg')
    const sample = await read()
    if (engine === 'WebGPU') assert.ok(sample.dispatches > (warm.at(-1) ?? first).dispatches)
    warm.push(sample)
  }
  const scores = warm.map(s => s.score)
  assert.equal(scores.at(-1), first.score)
  assert.ok(new Set(scores).size > 1, 'Uploaded photos must affect predictions')
  const median = metric => warm.map(s => s[metric]).sort((a,b) => a-b)[Math.floor(warm.length / 2)]
  console.log('PASS · ' + engine + ' · ' + modelPath + ' · first analysis ' + first.analysis.toFixed(1)
    + ' ms (session.run ' + first.run.toFixed(1) + ' ms) · ' + warm.length + ' warm session.run samples ['
    + warm.map(s => s.run.toFixed(1)).join(', ') + '] ms · median ' + median('run').toFixed(1)
    + ' ms · warm analysis median ' + median('analysis').toFixed(1) + ' ms · scores ' + scores.join(', '))
  return scores
}

const web = fileURLToPath(new URL('../web/', import.meta.url))
process.chdir(web)
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const browser = await chromium.launch()
const errors = []
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } })
page.setDefaultTimeout(8000)
const button = name => page.getByRole('button', { name, exact: true })
const visible = text => page.getByText(text).first().waitFor({ state: 'visible' })
const card = page.locator('.stage .pawcard')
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
    path: fileURLToPath(new URL('node_modules/.tmp/' + name + '.png', import.meta.url)), fullPage: true })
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
  const wasmScores = await verifyVision(page, 'WASM')
  await button('How it works').click()
  const about = page.getByRole('dialog')
  for (const text of ['trained ONNX model', 'trained LightGBM model', 'demo profiles are fictional', 'payments are simulated']) {
    await about.getByText(text).waitFor()
  }
  await button('Close').click()
  await verifyEdition(false)
  assert.match(await card.getAttribute('aria-label'), /Milo with Sunny, Johor, Pawpularity/)
  await snap('studio')
  await button('Photo insights').click()
  assert.equal(await page.locator('.flag-grid > div').count(), 12)
  await button('Photo insights').click()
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
  assert.match(await card.getAttribute('aria-label'), /Olive with Luna, Kuala Lumpur.*RM 25 Vax & Deworm Share/)
  await button('Enlarge preview').click()
  await page.locator('dialog .pawcard[width="960"]').waitFor()
  await button('Close').click()
  await button('Sponsor & unlock HD').click()
  await button('Simulate RM 25 pledge').waitFor()
  await page.getByRole('button', { name: /Spay \/ Neuter Share/ }).click()
  await button('Simulate RM 50 pledge').waitFor()
  assert.match(await card.getAttribute('aria-label'), /RM 50 Spay \/ Neuter Share, Free Preview/)
  await page.getByRole('button', { name: /Shelter Meals Share/ }).click()
  await button('DuitNow QR').click()
  await page.locator('dialog .note svg').waitFor()
  await button('Stripe').click()
  await visible('Stripe Sandbox')
  await button('FPX').click()
  await snap('checkout')
  await verifyPledge('Simulate RM 10 pledge', 'approved')
  await visible('HD PawCard unlocked')
  const [download] = await Promise.all([page.waitForEvent('download'), button('Download HD PawCard').click()])
  const png = await readFile(await download.path())
  assert.match(download.suggestedFilename(), /Olive-RM10\.png$/)
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1920, 2400])
  await button('Close').click()
  await verifyEdition(true)
  assert.match(await card.getAttribute('aria-label'), /RM 10 Shelter Meals Share, Unlocked HD/)
  await button('RM 50').click()
  await verifyEdition(false)
  await button('Sponsor & unlock HD').waitFor()
  await button('RM 10').click()
  await verifyEdition(true)
  await button('Download HD card').waitFor()
  await button('Impact').click()
  await page.getByRole('dialog').getByText('RM 10', { exact: true }).waitFor()
  await button('Close').click()
  console.log('PASS · fresh upload, twin search, preview, sandbox, HD export, impact')

  await openTrainedTab('Rescuer Widget', contract.models.model_3_adoption_risk_lgbm)
  await visible('Care goal')
  await visible('before isotonic calibration · WASM')
  const risk = await page.locator('.big-value').textContent()
  await page.getByLabel('Health').selectOption({ label: 'Serious injury' })
  await visible('Vet care')
  assert.notEqual(await page.locator('.big-value').textContent(), risk)
  await page.locator('input[type=file]').last().setInputFiles('public/pets/tofu.jpg')
  await button('Upload photo').waitFor()
  await page.getByLabel('Listing name').fill('Tofu')
  await button('Preview listing').click()
  await page.getByRole('dialog').getByText('Tofu', { exact: true }).waitFor()
  await button('Close').click()
  await snap('rescuer')
  await openTrainedTab('Fraud Shield', contract.models.model_4_fraud_shield)
  // Check the burst before any duplicate can influence the Worker's score.
  await button('Bot burst').click()
  const blockedScore = await verifyPledge('Test pledge with Worker', 'blocked')
  await visible('blocked')
  const estimate = page.locator('.row').filter({ hasText: 'Browser estimate' }).locator('b')
  assert.equal(await estimate.textContent(), Math.round(blockedScore * 100) + '%')
  await button('Check for duplicates').click()
  await visible('No close match')
  await button('Check for duplicates').click()
  await visible('Possible duplicate')
  await snap('shield')
  console.log('PASS · widget edits, dHash resubmission, simulated bot block')
  for (const width of [320, 390, 768, 840, 1024]) {
    await page.setViewportSize({ width, height: 840 })
    for (const id of ['studio','rescuer','shield']) {
      await page.locator('nav a[href="#' + id + '"]').click()
      await page.locator('nav a[href="#' + id + '"][aria-current]').waitFor()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert.equal(overflow, 0, id + ' has horizontal overflow at ' + width)
    }
  }
  await page.setContent('<body><script src="' + origin + '/widget.js"></script></body>')
  await page.frameLocator('iframe').getByText('Care goal').waitFor()
  console.log('PASS · mobile layouts and drop-in iframe')

  const gpu = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] })
  try {
    const probe = await gpu.newPage()
    monitor(probe)
    await probe.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort())
    const scores = await verifyVision(probe, 'WebGPU')
    scores.forEach((score, i) => assert.ok(Math.abs(score - wasmScores[i]) <= 1, 'Backend score mismatch for ' + uploads[i]))
  } finally { await gpu.close() }
  assert.deepEqual(errors, [])
} catch (error) {
  console.log(errors, await page.locator('body').innerText().catch(() => ''))
  throw error
} finally {
  await browser.close()
  await server.close()
}
