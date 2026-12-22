import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import contract from '../contracts/model_contract.json'
import { handle, limit, type Store } from '../worker/src/api'
import adoptionModel from '../web/public/models/adoption_lgbm.json'
import fraudModel from '../web/public/models/fraud_lgbm.json'
import catalog from '../web/public/models/twin_catalog.json'
import { adoption, api, currency, fraud, twins, vision } from '../web/src/core/contract'
import { dHash, hamming, decision, scoreFraud, jaccard } from '../web/src/core/shield'
import { explain, predict, isotonic, type Model } from '../web/src/core/trees'
import { budget, evaluate, listingFeatures } from '../web/src/core/adoption'
import { cropBox, mockVision, mountCrop, postprocess, preprocess } from '../web/src/core/vision'
import { allocation, careShare, regionFor, topTraits } from '../web/src/core/collectible'
import { rankTwins, type Pet } from '../web/src/core/twins'

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b)
const keys = (a: object, b: object) => assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort())
const listing = {
  Type: 1, Age: 60, Breed1: 307, Breed2: 0, Gender: 1, Color1: 1, Color2: 0, Color3: 0,
  MaturitySize: 2, FurLength: 1, Vaccinated: 2, Dewormed: 3, Sterilized: 2, Health: 3,
  Quantity: 1, Fee: 0, State: 41326, VideoAmt: 0, PhotoAmt: 1, description: 'Small  friendly dog 🐕',
}
const photo = { score: 47, flags: { Blur: .56, Eyes: .45, Face: .78 } }
const telemetry = {
  requests_last_60s: 1, requests_last_10m: 2, inter_arrival_cv: .3, session_duration_sec: 40,
  pointer_events_count: 8, unique_referrals_per_ip_24h: 1, image_dhash_min_hamming: 64,
  desc_duplicate_jaccard: 0, pledge_amount_zscore: 0, is_headless_ua: 0,
}
const pledge = {
  pet_id: catalog[0].pet_id, tier_id: 'vax_deworm', amount_myr: 25,
  payment_method: currency.payment_methods_simulated[0], referral_code: 'sample', telemetry,
}
const bytes = readFileSync(new URL('../web/public/models/twin_index_int8.bin', import.meta.url))

test('fixtures match contract 1.0.0, including exact input and output fields', () => {
  assert.equal(contract.contract_version, '1.0.0')
  assert.deepEqual(adoptionModel.feature_names, adoption.feature_order)
  assert.deepEqual(fraudModel.feature_names, fraud.feature_order)
  assert.deepEqual(Object.keys(telemetry), fraud.feature_order)
  keys(pledge, api.endpoints[0].request!)
  const features = listingFeatures(listing, photo)
  assert.deepEqual(Object.keys(features), adoption.feature_order)
  assert.equal(features.desc_word_count, 4)
  assert.equal(features.desc_char_len, Array.from(listing.description).length)
  assert.equal(features.medical_unmet_count, 3)
  const result = evaluate(listing, photo, adoptionModel)
  keys(result, adoption.output_schema)
  keys(result.itemized_care_goal_myr[0], adoption.output_schema.itemized_care_goal_myr[0])
  keys(result.top_risk_factors[0], adoption.output_schema.top_risk_factors[0])
  assert.equal(result.risk_tier, 'HIGH')
  assert.equal(result.calibrated_prob_p4, isotonic(result.raw_prob_p4, adoptionModel.calibration))
  assert.ok(result.top_risk_factors[0].action_tip.length > 0)
  for (const pet of catalog) keys(pet, twins.catalog_record_schema)
  assert.equal(bytes.length, catalog.length * twins.embedding_dim)
})

test('care items respect species, pending or unknown history, and injury', () => {
  assert.deepEqual(budget(listing, 60).map(x => x.amount_myr), [190,60,25,180,450])
  assert.deepEqual(budget({ ...listing, Type: 2, Health: 2, Vaccinated: 1 }, 30).map(x => x.amount_myr), [65,25,120,150])
})

const leaf = (leaf_value: number, leaf_count = 1) => ({ leaf_value, leaf_count })
const tree = {
  split_feature: 0, threshold: 4, decision_type: '<=', default_left: false, internal_count: 4,
  left_child: leaf(-1, 2),
  right_child: { split_feature: 1, threshold: '1||3', decision_type: '==', default_left: false,
    internal_count: 2, left_child: leaf(3), right_child: leaf(1) },
}
const model: Model = { feature_names: ['a','b'], tree_info: [{ tree_structure: tree }, { tree_structure: leaf(.25) }] }
test('binary LightGBM sums leaf margins then applies sigmoid, including missing and categorical routes', () => {
  const run = (a: number, b: number) => predict(model, ['a','b'], { a,b })
  assert.equal(run(4, 3).margin, -.75)
  assert.equal(run(NaN, 3).margin, 3.25)
  assert.equal(run(9, 2).margin, 1.25)
  close(run(5, 1).raw, 1 / (1 + Math.exp(-3.25)))
  assert.throws(() => predict(model, ['b','a'], { a: 4, b: 3 }))
  assert.throws(() => predict(model, ['a','b'], { a: 4 }))
})

test('path-dependent contributions match enumerated two-feature Shapley values and conserve margin', () => {
  const { baseline, contributions } = explain(model, [7,1])
  close(baseline, .75)
  close(contributions[0], 1.75)
  close(contributions[1], .75)
  const repeated = structuredClone(model)
  repeated.tree_info[0].tree_structure = { ...tree, right_child: { ...tree.right_child, split_feature: 0 } }
  const result = explain(repeated, [7,1])
  close(result.baseline + result.contributions[0], 1.25)
  assert.equal(result.contributions[1], 0)
})

test('isotonic interpolation handles clipping, knots, plateaus and invalid exports', () => {
  const k = { method: 'isotonic_piecewise_linear', knots_x: [.1,.4,.6,.8], knots_y: [.03,.3,.3,.9] }
  close(isotonic(0,k), .03)
  close(isotonic(.4,k), .3)
  close(isotonic(.5,k), .3)
  close(isotonic(.7,k), .6)
  close(isotonic(1,k), .9)
  assert.throws(() => isotonic(.3,{ ...k, knots_x: [.1,.1,.6,.8] }))
  assert.throws(() => isotonic(.3,{ ...k, knots_y: [.3,.1,.6,.8] }))
})

test('dHash uses row-major, high bit first, strict right > left and retains 64 bits', () => {
  const pixels = new Uint8Array(72)
  pixels[1] = pixels[71] = 1
  assert.equal(dHash(pixels), '8000000000000001')
  assert.equal(dHash(new Uint8Array(72)), '0000000000000000')
  assert.equal(hamming('f'.repeat(16), '0'.repeat(16)), 64)
  assert.equal(hamming('aaaaaaaaaaaaaaaa', 'AAAAAAAAAAAAAAAA'), 0)
  assert.throws(() => hamming('f','0'))
  assert.equal(jaccard(['a','b','b'], ['b','c']), 1/3)
  assert.equal(jaccard([], []), 0)
})

test('fraud policy edges, including the inclusive 0.70 block', () => {
  assert.deepEqual([0,.34999,.35,.69999,.70,1].map(decision),
    ['approved','approved','challenged','challenged','blocked','blocked'])
  assert.throws(() => decision(NaN))
  assert.equal(scoreFraud(telemetry, fraudModel).status, 'approved')
  assert.equal(scoreFraud({ ...telemetry, image_dhash_min_hamming: 6 }, fraudModel).status, 'challenged')
  assert.equal(scoreFraud({ ...telemetry, requests_last_60s: 50, requests_last_10m: 100, is_headless_ua: 1 }, fraudModel).status, 'blocked')
})

test('vision normalizes NCHW RGB, postprocesses 12 flags, clamps, crops and has a repeatable fallback', () => {
  const rgba = new Uint8ClampedArray(224 * 224 * 4)
  rgba.set([255, 128, 0, 255])
  const v = preprocess(rgba)
  close(v[0], (1 - .485) / .229)
  close(v[224 * 224], (128 / 255 - .456) / .224)
  close(v[224 * 224 * 2], -.406 / .225)
  const result = mockVision(rgba)
  assert.deepEqual(mockVision(rgba), result)
  assert.deepEqual(Object.keys(result.flags), vision.outputs.composition_logits.flag_names)
  close(Math.hypot(...result.embedding), 1)
  const grid = new Float32Array(49)
  grid[48] = 1
  const p = postprocess({ pawpularity: [-1], composition_logits: Array(12).fill(0), embedding: result.embedding, saliency_grid: grid })
  assert.equal(p.score, 1)
  assert.equal(p.flags.Eyes, .5)
  assert.deepEqual(cropBox(200,100,grid,true), { x: 110, y: 10, size: 90 })
})

test('INT8 retrieval respects emb_index, cosine sign, need and state', () => {
  const query = new Float32Array(128)
  query[0] = 1
  const index = new Int8Array(256)
  index[0] = -127
  index[128] = 100
  const pets = catalog.slice(0,2) as Pet[]
  const ranked = rankTwins(query, index, pets, 'Dog')
  assert.equal(ranked[0].pet_id, pets[1].pet_id)
  close(ranked[0].rank, .55 + .35 * .51 + .10 * .60)
  assert.equal(ranked[1].similarity, -1)
  assert.equal(rankTwins(query, index, pets, 'Dog', pets[0].state_id).length, 1)
  assert.throws(() => rankTwins(query, new Int8Array(1), pets, 'Dog'))
})

test('archival mounts preserve aspect and follow attention without exceeding image bounds', () => {
  const grid = new Float32Array(49)
  grid[48] = 1
  for (const [w,h] of [[900,400],[300,850],[224,224]]) {
    const smart = mountCrop(w,h,grid,true)
    const plain = mountCrop(w,h,grid,false)
    close(smart.w / smart.h, 402 / 332)
    close(smart.w / plain.w, .9)
    close(plain.x * 2 + plain.w, w)
    close(plain.y * 2 + plain.h, h)
    assert.ok(smart.x >= 0 && smart.y >= 0 && smart.x + smart.w <= w && smart.y + smart.h <= h)
    assert.ok(smart.x > plain.x && smart.y > plain.y)
  }
})

test('card ranks model flags, respects contract order on ties and covers every state', () => {
  const flags = Object.fromEntries(vision.outputs.composition_logits.flag_names.map(k => [k,.1]))
  Object.assign(flags, { Near: .95, Eyes: .95, Action: .99, Face: .85 })
  assert.deepEqual(topTraits(flags), ['Action Pose', 'Expressive Eyes', 'Close-Up'])
  for (const state of contract.malaysia_states) assert.match(regionFor(state.name).code, /^[A-Z]{3}$/)
})

test('the notebook duplicate search can miss a four-bit neighbor', () => {
  const a = '0000000000000000', b = '0001000100010001'
  assert.equal(hamming(a,b), 4)
  for (let i = 0; i < 16; i += 4) assert.notEqual(a.slice(i, i + 4), b.slice(i, i + 4))
})

function worker() {
  const data = new Map()
  const db: Store = { async get(key) { return data.get(key) }, async put(key,v) { data.set(key, v) } }
  return (index: number, body?: unknown, time = 1000, ip = '127.0.0.1') => {
    const { method, path } = api.endpoints[index]
    return handle(new Request('https://example.test' + path, { method, body: JSON.stringify(body),
      headers: { 'CF-Connecting-IP': ip, 'X-Inference-Ms': '32' } }), db, time)
  }
}
test('Worker returns contract receipts, deduplicates referrals, counts unique high risk pets and rejects price tampering', async () => {
  const request = worker()
  const response = await (await request(0,pledge)).json()
  assert.equal(response.status, 'approved')
  keys(response, api.endpoints[0].response)
  keys(response.receipt, api.endpoints[0].response.receipt!)
  assert.equal(response.sponsor_match_myr, 2)
  assert.deepEqual(response.receipt, { shelter_share_myr:22.5, platform_share_myr:2, gateway_est_myr:.5, timestamp_utc:new Date(1000).toISOString() })
  assert.equal((await (await request(0,pledge)).json()).sponsor_match_myr, 0)
  for (const change of [{ amount_myr:1 }, { tier_id:'wrong' }, { pet_id:'unknown' }, { payment_method:'live' }, { telemetry:{} }]) {
    assert.equal((await request(0,{ ...pledge, ...change })).status, 400)
  }
  const blocked = await (await request(0,{ ...pledge, telemetry: { ...telemetry, requests_last_60s: 60, requests_last_10m: 210, is_headless_ua:1 } })).json()
  assert.equal(blocked.status, 'blocked')
  assert.equal(blocked.receipt.shelter_share_myr, 0)
  const impact = await (await request(2)).json()
  keys(impact, api.endpoints[2].response)
  assert.deepEqual(impact, { total_simulated_myr:50, high_risk_pets_funded:1, blocked_bot_attempts:1, avg_client_inference_ms:32 })
})

test('Worker duplicate threshold is inclusive, validates digests and uses server-side similarity', async () => {
  const request = worker()
  const check = async (dhash_hex: string) => (await request(1, { dhash_hex, desc_shingles:['abc'] })).json()
  const empty = await check('0000000000000000')
  keys(empty, api.endpoints[1].response)
  assert.equal(empty.min_hamming, 64)
  assert.equal(empty.is_duplicate, false)
  const match = await check('000000000000003f')
  assert.equal(match.min_hamming, 6)
  assert.equal(match.is_duplicate, true)
  assert.ok(match.matched_pet_id)
  const result = await (await request(0,pledge)).json()
  assert.equal(result.status, 'blocked')
  assert.equal((await check('000000000000007f')).is_duplicate, false)
  assert.equal((await request(1,{ dhash_hex:'zzz',desc_shingles:[] })).status, 400)
})

test('rate limit isolates IPs and expires on a sliding window', async () => {
  const request = worker()
  for (let i = 0; i < limit; i++) assert.equal((await request(2)).status, 200)
  assert.equal((await request(2)).status, 429)
  assert.equal((await request(2, undefined, 1000, 'other')).status, 200)
  assert.equal((await request(2, undefined, 61000)).status, 200)
})

test('a challenge does not consume a match or unlock any funds', async () => {
  const request = worker()
  const challenge = await (await request(0, { ...pledge, telemetry: { ...telemetry, image_dhash_min_hamming: 6 } })).json()
  assert.equal(challenge.status, 'challenged')
  assert.equal(challenge.receipt.platform_share_myr, 0)
  assert.equal(challenge.sponsor_match_myr, 0)
  assert.equal((await (await request(0, pledge)).json()).sponsor_match_myr, 2)
  assert.equal((await (await request(2)).json()).total_simulated_myr, 25)
})

test('each checkout method and contract tier conserves the exact amount', async () => {
  for (const payment_method of currency.payment_methods_simulated) {
    const request = worker()
    for (const tier of currency.tiers) {
      const response = await request(0, { ...pledge, tier_id: tier.id, amount_myr: tier.amount_myr,
        payment_method, referral_code: null })
      const { receipt, status } = await response.json()
      assert.equal(status, 'approved')
      const parts = allocation(tier)
      assert.deepEqual(parts.map(p => p.pct), [90,8,2])
      assert.deepEqual(parts.map(p => p.amount), [receipt.shelter_share_myr, receipt.platform_share_myr, receipt.gateway_est_myr])
      assert.match(careShare(tier).title, /Share$/)
      assert.ok(careShare(tier).description.startsWith('RM ' + receipt.shelter_share_myr))
      close(receipt.shelter_share_myr + receipt.platform_share_myr + receipt.gateway_est_myr, tier.amount_myr)
    }
  }
})
