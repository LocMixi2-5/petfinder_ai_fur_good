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
  // Exercise the uint8 activation/weight path used by dynamic Conv quantization.
  // A depthwise identity kernel preserves the input up to quantization error.
  const attr = (name, i) => ({ name, type: 2, i })
  graph.initializer.push(
    { name: 'kernel', dims: [3, 1, 3, 3], dataType: 2, int32Data: Array.from({ length: 27 }, (_, i) => i % 9 === 4 ? 129 : 128) },
    { name: 'w_zero', dims: [], dataType: 2, int32Data: [128] },
  )
  graph.node.push(
    { opType: 'DynamicQuantizeLinear', input: [input.name], output: ['q', 'scale', 'zero'] },
    { opType: 'ConvInteger', input: ['q', 'kernel', 'zero', 'w_zero'], output: ['int_conv'], attribute: [attr('group', 3)] },
    { opType: 'Cast', input: ['int_conv'], output: ['conv'], attribute: [attr('to', 1)] },
    { opType: 'Mul', input: ['conv', 'scale'], output: ['dequantized'] },
    { opType: 'ReduceMean', input: ['dequantized'], output: ['mean'], attribute: [attr('keepdims', 0)] },
  )
  for (const [name, { shape }] of Object.entries(outputs)) {
    const source = name + '_constant'
    graph.initializer.push({ name: source, dataType: 1, dims: shape,
      floatData: Array(shape.reduce((a, b) => a * b)).fill(name === 'pawpularity' ? .42 : 1) })
    graph.node.push(name === 'composition_logits'
      ? { opType: 'Add', input: [source, 'mean'], output: [name] }
      : { opType: 'Identity', input: [source], output: [name] })
    graph.output.push(info(name, shape))
  }
  return Buffer.from(onnx.ModelProto.encode({ irVersion: 8, opsetImport: [{ version: 17 }], graph }).finish())
}

async function verifyConvolution(probe) {
  await probe.getByRole('button', { name: 'Photo insights' }).click()
  // White RGB is ~2.44 after ImageNet normalization. The fixture adds a
  // unit bias, giving sigmoid(3.44) ≈ 97%, versus 73% for a constant logit.
  const white = await probe.evaluate(() => {
    const c = document.createElement('canvas')
    const ctx = c.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, c.width, c.height)
    return c.toDataURL().split(',')[1]
  })
  await probe.locator('input[type=file]').first().setInputFiles({
    name: 'white.png', mimeType: 'image/png', buffer: Buffer.from(white, 'base64'),
  })
  await probe.locator('.flag-grid b').first().filter({ hasText: '97%' }).waitFor({ timeout: 5000 })
  assert.equal(await probe.locator('.score-label strong').textContent(), '42/100')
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
  await verifyEdition(false)
  assert.match(await card.getAttribute('aria-label'), /Milo with Biscuit, Selangor, Pawpularity/)
  await snap('studio')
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
  await button('Simulate RM 10 pledge').click()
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
  await verifyConvolution(page)
  assert.deepEqual(errors, [])
  console.log('PASS · ONNX Runtime Web WASM fallback, dynamic uint8 ConvInteger and output decoding')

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
      await verifyConvolution(probe)
      console.log('PASS · ONNX Runtime Web with software WebGPU and dynamic uint8 ConvInteger graph')
    } else console.log('SKIP · WebGPU unavailable on this machine')
  } finally { await gpu.close() }
} catch (error) {
  console.log(errors, await page.locator('body').innerText().catch(() => ''))
  throw error
} finally {
  await browser.close()
  await server.close()
}
