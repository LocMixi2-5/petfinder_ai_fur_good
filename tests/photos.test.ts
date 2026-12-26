import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { artifactUrl, states, twins } from '../web/src/core/contract'
import { petImage, rankTwins, type Pet } from '../web/src/core/twins'
import { hardwareAdapter, loadCatalog } from '../web/src/photos'

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url))
const catalog: Pet[] = JSON.parse(read(twins.metadata_path).toString())
const bytes = read(twins.binary_path)

test('WebGPU accepts explicitly non-fallback hardware and keeps the checked adapter', async () => {
  for (const adapter of [
    { info: { isFallbackAdapter: false, vendor: 'nvidia' } },
    { isFallbackAdapter: false, info: { architecture: 'apple' } },
  ]) {
    assert.equal(await hardwareAdapter({ async requestAdapter() { return adapter } }), adapter)
  }
})

test('missing, blocked, unverified, slow and software GPU adapters select WASM', async () => {
  assert.equal(await hardwareAdapter(), null)
  assert.equal(await hardwareAdapter({ async requestAdapter() { throw new Error('Unavailable') } }), null)
  assert.equal(await hardwareAdapter({ requestAdapter: () => new Promise(() => {}) }, 5), null)
  for (const adapter of [
    null, {}, { isFallbackAdapter: true }, { info: { isFallbackAdapter: true } },
    { isFallbackAdapter: true, info: { isFallbackAdapter: false } },
    { isFallbackAdapter: false, info: { architecture: 'swiftshader' } },
    { info: { isFallbackAdapter: false, description: 'Mesa llvmpipe (LLVM)' } },
    { info: { isFallbackAdapter: false, device: 'Microsoft Basic Render Driver' } },
  ]) {
    assert.equal(await hardwareAdapter({ async requestAdapter() { return adapter } }), null)
  }
})

test('trained Rescue Twin loader reads the exact 6,144 bytes and 48 profiles without re-embedding', async t => {
  const assets = new Map([
    [artifactUrl(twins.binary_path), bytes],
    [artifactUrl(twins.metadata_path), read(twins.metadata_path)],
  ])
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    requests.push(url)
    return new Response(assets.get(url), { status: assets.has(url) ? 200 : 404 })
  })
  // No DOM or Image exists here. Any attempt to analyze a portrait would fail.
  const { pets, index } = await loadCatalog()
  assert.deepEqual(requests.sort(), [...assets.keys()].sort())
  assert.equal(index.byteLength, 6144)
  assert.ok(Buffer.from(index.buffer).equals(bytes))
  assert.deepEqual(pets, catalog)
  assert.equal(pets.length, 48)
  assert.equal(new Set(pets.map(p => p.pet_id)).size, 48)
  assert.equal(new Set(pets.map(petImage)).size, 48)
  for (const pet of pets) {
    const image = read('web/public' + petImage(pet))
    assert.equal(image.readUInt16BE(0), 0xffd8)
    assert.equal(image.readUInt16BE(image.length - 2), 0xffd9)
  }
})

test('state and species filters return exactly the matching catalog pets across 15 Malaysian states', () => {
  const ids = new Set(catalog.map(p => p.state_id))
  assert.equal(ids.size, 15)
  for (const pet of catalog) {
    assert.equal(states.find(s => s.id === pet.state_id)?.name, pet.state_name)
  }
  const index = new Int8Array(bytes)
  const query = Float32Array.from(index.subarray(0, twins.embedding_dim))
  for (const species of ['Dog', 'Cat'] as const) {
    assert.equal(rankTwins(query, index, catalog, species).length, 24)
    for (const state of states) {
      const expected = catalog.filter(p => p.species === species && p.state_id === state.id)
      const matches = rankTwins(query, index, catalog, species, state.id)
      assert.deepEqual(matches.map(p => p.pet_id).sort(), expected.map(p => p.pet_id).sort(), state.name)
    }
  }
})

test('published asset licenses include the complete portrait attribution section exactly once', () => {
  const normalize = (path: string) => read(path).toString().replaceAll('\r\n', '\n').trim()
  const credits = normalize('ml/photo_attributions.txt').replace('PawSpark','TajaEkor')
  const licenses = normalize('web/public/asset-licenses.txt')
  for (const entry of credits.split('\n').filter(x => x.startsWith('- web/public/'))) {
    assert.equal(licenses.split(entry.split(' (')[0] + ' (').length, 2)
  }
  assert.ok(licenses.endsWith('\n\n' + credits))
  assert.equal(licenses.indexOf(credits), licenses.lastIndexOf(credits))
})
