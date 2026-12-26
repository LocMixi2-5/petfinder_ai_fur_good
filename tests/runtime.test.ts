import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { api, currency } from '../web/src/core/contract'
import vectors from '../contracts/mmas_golden_vectors.json'

const requireWorker = createRequire(new URL('../worker/package.json', import.meta.url))
const { Miniflare, convertV4MiniflareOptions } = requireWorker('miniflare')
const { build } = requireWorker('esbuild')

test('workerd SQLite ledger serializes concurrent gifts, blocks bot CSR and commits only eligible funding', async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../worker/src/index.ts', import.meta.url))],
    bundle: true, format: 'esm', platform: 'browser', write: false,
  })
  const runtime = new Miniflare(convertV4MiniflareOptions({
    cf: false, modules: true, script: outputFiles[0].text, compatibilityDate: '2025-11-01',
    durableObjects: { LEDGER: { className: 'Ledger', useSQLite: true } },
  }))
  const telemetry = {
    requests_last_60s: 1, requests_last_10m: 3, inter_arrival_cv: .72, session_duration_sec: 95,
    pointer_events_count: 65, unique_referrals_per_ip_24h: 0, image_dhash_min_hamming: 32,
    desc_duplicate_jaccard: .04, pledge_amount_zscore: 0, is_headless_ua: 0,
  }
  async function call(index: number, data?: unknown) {
    const { method, path } = api.endpoints[index]
    const response = await runtime.dispatchFetch('http://localhost' + path, {
      method, body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' },
    })
    assert.equal(response.status,200,path)
    return response.json()
  }
  try {
    const campaign = { sponsor_name: 'Care team', budget_myr: 2000, mode: 'direct_milestones',
      region_filter: 'other_states', species_filter: 'all', milestone_focus: 'all', telemetry }
    const start = await call(3)
    const preview = await call(4,campaign)
    assert.equal(preview.committed,false)
    assert.equal(preview.lift_vs_static.extra_milestones,vectors.csr_benchmark_2000_other_states.extra_milestones)
    const denied = await call(4,{ ...campaign,commit_to_ledger:true,
      telemetry:{ ...telemetry,requests_last_60s:18,requests_last_10m:60 } })
    assert.equal(denied.status,'blocked')
    assert.deepEqual(await call(3),start)
    const donate = (pet_id: string) => call(0,{ pet_id, tier_id:'vax_deworm', amount_myr:25,
      payment_method:currency.payment_methods_simulated[0], referral_code:null, telemetry })
    const gifts = await Promise.all([donate('bintang'),donate('rambutan')])
    assert.ok(gifts.every(g => g.status === 'approved' && g.csr_match_myr === 25))
    const live = await call(3)
    assert.equal(live.csr_pool.remaining_myr,4950)
    assert.equal(live.global_stats.total_net_shelter_myr,95)
    const replenished = await call(4,{ ...campaign,mode:'match_pool_topup',commit_to_ledger:true })
    assert.ok(replenished.committed)
    const funded = await call(4,{ ...campaign,budget_myr:50000,region_filter:'all',commit_to_ledger:true })
    assert.ok(funded.committed)
    const impact = await call(2)
    assert.equal(impact.total_simulated_myr,50)
    assert.equal(impact.blocked_bot_attempts,1)
    assert.equal(impact.csr_pool_remaining_myr,6790)
    assert.equal(impact.completed_milestones_total,live.global_stats.completed_milestones_total + funded.mmas_plan.completed_milestones)
    const image = { dhash_hex:'0011223344556677',desc_shingles:['abc'] }
    assert.equal((await call(1,image)).is_duplicate,false)
    assert.equal((await call(1,image)).is_duplicate,true)
  } finally {
    await runtime.dispose()
  }
})
