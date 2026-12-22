import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { preview } from '../web/node_modules/vite/dist/node/index.js'

const require = createRequire(import.meta.url)
const contract = require('../contracts/model_contract.json')
const { onnx } = require('../web/node_modules/onnxruntime-web/lib/onnxjs/ort-schema/protobuf/onnx.js')

// Serve a tiny valid ONNX graph in memory. Never replace any real model file.
function fixture() {
  const { input, outputs } = contract.models.model_1_vision_onnx
  const info = (name, dims) => ({ name, type: { tensorType: { elemType: 1,
    shape: { dim: dims.map(dimValue => ({ dimValue })) } } } })
  const graph = { name: 'fixture', input: [info(input.name, input.shape)], output: [], node: [], initializer: [] }
  for (const [name, { shape }] of Object.entries(outputs)) {
    const source = name + '_constant'
    graph.initializer.push({ name: source, dataType: 1, dims: shape,
      floatData: Array(shape.reduce((a, b) => a * b)).fill(name === 'pawpularity' ? .42 : 1) })
    graph.node.push({ opType: 'Identity', input: [source], output: [name] })
    graph.output.push(info(name, shape))
  }
  return Buffer.from(onnx.ModelProto.encode({ irVersion: 8, opsetImport: [{ version: 13 }], graph }).finish())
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
const snap = async name => {
  if (process.env.PAW_SCREENSHOTS) await page.screenshot({
    path: fileURLToPath(new URL('node_modules/.tmp/' + name + '.png', import.meta.url)), fullPage: true })
}
page.on('pageerror', e => errors.push(String(e)))
page.on('console', msg => {
  if (msg.type() !== 'error') return
  // Emscripten routes ORT's native stderr to console.error even for this startup warning.
  if (/\[W:onnxruntime:Default, cpuid_info\.cc:\d+ LogEarlyWarning\] Unknown CPU vendor/.test(msg.text())) {
    console.warn('ORT warning · browser WASM cannot identify the host CPU vendor')
  } else errors.push(msg.text())
})
page.on('request', req => {
  if (req.url().startsWith('http') && !req.url().startsWith(origin + '/')) errors.push('External request ' + req.url())
  if (req.method() === 'POST') {
    const data = req.postData() ?? ''
    if (!req.url().startsWith(origin + '/api/v1/') || data.length > 4000 || data.includes('gentle') ||
        !req.headers()['content-type']?.startsWith('application/json')) errors.push('Unexpected payload')
  }
})

try {
  await page.goto(origin + '/?ref=browser')
  await visible('Demo model')
  await button('Photo insights').click()
  assert.equal(await page.locator('.flag-grid > div').count(), 12)
  await button('Photo insights').click()
  await page.getByLabel('Pet name').fill('Olive')
  await page.locator('input[type=file]').first().setInputFiles('public/pets/luna.jpg')
  await button('Cat').click()
  await page.locator('canvas[aria-label*="Olive"]').waitFor()
  await button('Change twin').click()
  await page.getByLabel('Filter by state').selectOption({ label: 'Kuala Lumpur' })
  await page.getByRole('button', { name: /Luna ·/ }).click()
  await button('Rose').click()
  await button('Smart crop').click()
  await button('Enlarge preview').click()
  await page.locator('dialog .pawcard[width="960"]').waitFor()
  await button('Close').click()
  await button('Sponsor & unlock HD').click()
  await button('DuitNow QR').click()
  await page.locator('dialog .note svg').waitFor()
  await button('Stripe').click()
  await visible('Stripe Sandbox')
  await button('FPX').click()
  await snap('checkout')
  await button('Simulate RM 10 pledge').click()
  await visible('HD PawCard unlocked')
  const [download] = await Promise.all([page.waitForEvent('download'), button('Download HD PawCard').click()])
  const png = await readFile(await download.path())
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1920, 2400])
  await button('Close').click()
  await button('Impact').click()
  await visible('RM 10')
  await button('Close').click()
  console.log('PASS · fresh upload, twin search, preview, sandbox, HD export, impact')

  await page.getByRole('link', { name: 'Rescuer Widget' }).click()
  await visible('Care goal')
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
  await page.getByRole('link', { name: 'Fraud Shield' }).click()
  await button('Check for duplicates').click()
  await visible('No close match')
  await button('Check for duplicates').click()
  await visible('Possible duplicate')
  await button('Bot burst').click()
  await button('Test pledge with Worker').click()
  await visible('blocked')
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
  await page.goto(origin)
  await page.setContent('<body><script src="' + origin + '/widget.js"></script></body>')
  await page.frameLocator('iframe').getByText('Care goal').waitFor()
  console.log('PASS · mobile layouts and drop-in iframe')

  const serveModel = route => route.fulfill({
    contentType: 'application/octet-stream', body: fixture(),
  })
  await page.route('**/models/vision_int8.onnx', serveModel)
  // Force a failed WebGPU initialization and require a real ORT WASM session.
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  await page.goto(origin)
  await page.getByText(/WASM ·/).waitFor({ timeout: 30000 })
  assert.equal(await page.locator('.score-label strong').textContent(), '42/100')
  await visible('100% match')
  assert.deepEqual(errors, [])
  console.log('PASS · ONNX Runtime Web WASM fallback and output decoding')

  // SwiftShader exposes a software WebGPU adapter on headless machines.
  // Keep this browser isolated to the local test fixture.
  const gpu = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] })
  try {
    const probe = await gpu.newPage()
    await probe.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort())
    await probe.route('**/models/vision_int8.onnx', serveModel)
    await probe.goto(origin)
    if (await probe.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter()))) {
      await probe.getByText(/WebGPU ·/).waitFor({ timeout: 15000 })
      assert.equal(await probe.locator('.score-label strong').textContent(), '42/100')
      await probe.getByText('100% match').waitFor()
      console.log('PASS · ONNX Runtime Web with software WebGPU')
    } else console.log('SKIP · WebGPU unavailable on this machine')
  } finally { await gpu.close() }
} catch (error) {
  console.log(errors, await page.locator('body').innerText().catch(() => ''))
  throw error
} finally {
  await browser.close()
  await server.close()
}
