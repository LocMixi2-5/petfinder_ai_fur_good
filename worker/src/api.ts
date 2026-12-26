import { campaignResult, emptyBook, pets, pledgeResult, snapshot, type Book } from './ledger'
import fraudModel from '../../web/public/models/fraud_lgbm.json'
import { api, currency, fraud, type Pledge, type Campaign, type Metrics, states } from '../../web/src/core/contract'
import { hamming, jaccard, validHash, scoreFraud } from '../../web/src/core/shield'

export interface Store {
  get<T>(key: string): Promise<T | undefined>
  put<T>(key: string, value: T): Promise<void>
}

interface Visit {
  hits: number[]
  referrals: Record<string, number>
  matched?: Record<string, number>
  lastPhoto?: { distance: number; overlap: number; at: number }
}
type Photo = { id: string; hash: string; shingles: string[] }
const [pledge, check, impact, ledger, allocate] = api.endpoints
export const limit = 30
const minute = 60_000
const reply = (data: unknown, status = 200, headers: Record<string,string> = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
const bad = () => reply({ error: 'Invalid request' }, 400)

function validPledge(p: Pledge) {
  const tier = currency.tiers.find(t => t.id === p.tier_id)
  return tier && tier.amount_myr === p.amount_myr && pets.some(pet => pet.pet_id === p.pet_id) &&
    currency.payment_methods_simulated.includes(p.payment_method) &&
    (p.referral_code === null || (typeof p.referral_code === 'string' && /^[a-z0-9_-]{1,48}$/i.test(p.referral_code))) &&
    (p.apply_csr_match === undefined || typeof p.apply_csr_match === 'boolean')
}

function campaign(data: Record<string, unknown>): Campaign | null {
  const { sponsor_name: name, budget_myr: budget, mode, region_filter: region, species_filter: species,
    milestone_focus: focus, max_share_per_pet: cap = .2, commit_to_ledger: commit = false } = data
  if (typeof name !== 'string' || !name.trim() || name.length > 96 ||
    typeof budget !== 'number' || !Number.isFinite(budget) || budget < 500 || budget > 50000 ||
    Math.abs(Math.round(budget * 100) - budget * 100) > 1e-8 ||
    (mode !== 'direct_milestones' && mode !== 'match_pool_topup') ||
    typeof region !== 'string' || !['all','klang_valley','other_states', ...states.map(s => String(s.id))].includes(region) ||
    (species !== 'Dog' && species !== 'Cat' && species !== 'all') ||
    typeof focus !== 'string' || (focus !== 'all' && !currency.default_csr_pool.focus_milestone_types.includes(focus)) ||
    typeof cap !== 'number' || !Number.isFinite(cap) || cap < .05 || cap > .5 || typeof commit !== 'boolean') return null
  return { sponsor_name: name.trim(), budget_myr: budget, mode, region_filter: region, species_filter: species,
    milestone_focus: focus, max_share_per_pet: cap, commit_to_ledger: commit }
}

function validSignals(t: Pledge['telemetry']) {
  return t && fraud.feature_order.every(k => Number.isFinite(t[k]) && t[k] <= 1e7 &&
      (k === 'pledge_amount_zscore' ? t[k] >= -100 : t[k] >= 0)) &&
    t.image_dhash_min_hamming <= 64 && Number.isInteger(t.image_dhash_min_hamming) &&
    t.desc_duplicate_jaccard <= 1 && [0, 1].includes(t.is_headless_ua)
}

export async function handle(request: Request, db: Store, now = Date.now()) {
  const path = new URL(request.url).pathname
  const endpoint = api.endpoints.find(e => path === e.path)
  if (!endpoint) return reply({ error: 'Not found' }, 404)
  if (request.method !== endpoint.method) return reply({ error: 'Method not allowed' }, 405, { Allow: endpoint.method })

  const key = 'visit:' + (request.headers.get('CF-Connecting-IP') || 'local')
  const visit = await db.get<Visit>(key) ?? { hits: [], referrals: {} }
  visit.hits = visit.hits.filter(time => now - time < 10 * minute)
  const recent = visit.hits.filter(time => now - time < minute).length
  if (recent >= limit) return reply({ error: 'Rate limit reached. Try again in a minute.' }, 429, { 'Retry-After': '60' })
  visit.hits.push(now)
  await db.put(key, visit)
  const book = await db.get<Book>('book:v2') ?? emptyBook()
  if (endpoint === ledger) return reply(snapshot(book))
  if (endpoint === impact) {
    const stats = snapshot(book).global_stats
    return reply({
      total_simulated_myr: book.gross, high_risk_pets_funded: stats.unique_high_risk_pets_funded,
      blocked_bot_attempts: book.blocked, avg_client_inference_ms: book.samples ? Math.round(book.ms / book.samples) : 0,
      completed_milestones_total: stats.completed_milestones_total,
      csr_allocated_myr: Math.round((book.direct + book.pool.total_matched_myr) * 100) / 100,
      csr_pool_remaining_myr: book.pool.remaining_myr,
    } satisfies Metrics)
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') return bad()

  if (endpoint === check) {
    const { dhash_hex: hash, desc_shingles: shingles } = body
    if (!validHash(hash) || !Array.isArray(shingles) || shingles.length > 64 ||
        shingles.some(s => typeof s !== 'string' || s.length > 64)) return bad()
    const photos = await db.get<Photo[]>('photos') ?? []
    let distance = 64
    let overlap = 0
    let match: string | null = null
    for (const photo of photos) {
      const d = hamming(photo.hash, hash)
      if (d < distance) { distance = d; match = photo.id }
      overlap = Math.max(overlap, jaccard(photo.shingles, shingles))
    }
    const duplicate = distance <= fraud.image_dhash.duplicate_hamming_threshold
    visit.lastPhoto = { distance, overlap, at: now }
    await db.put(key, visit)
    if (!duplicate) {
      photos.push({ id: 'demo-' + crypto.randomUUID(), hash, shingles })
      // Bound storage even for unusually long shingle strings.
      const latest = photos.slice(-64)
      const encoder = new TextEncoder()
      while (encoder.encode(JSON.stringify(latest)).length > 100_000) latest.shift()
      await db.put('photos', latest)
    }
    return reply({ is_duplicate: duplicate, min_hamming: distance, matched_pet_id: duplicate ? match : null })
  }
  const p = body as unknown as Pledge
  const csr = endpoint === allocate ? campaign(body) : null
  if (!validSignals(p.telemetry) || (endpoint === pledge ? !validPledge(p) : !csr)) return bad()
  const t = { ...p.telemetry }
  const activeCodes = (codes: Record<string, number>) => Object.fromEntries(
    Object.entries(codes).filter(([, at]) => now - at < 1_440 * minute).slice(-512))
  visit.referrals = activeCodes(visit.referrals)
  visit.matched = activeCodes(visit.matched ?? {})
  const refKey = !csr && p.referral_code && 'ref:' + p.referral_code
  const repeated = refKey && refKey in visit.matched
  if (refKey) visit.referrals[refKey] = now
  t.requests_last_60s = Math.max(t.requests_last_60s, recent + 1)
  t.requests_last_10m = Math.max(t.requests_last_10m, visit.hits.length)
  t.unique_referrals_per_ip_24h = Math.max(t.unique_referrals_per_ip_24h, Object.keys(visit.referrals).length)
  t.is_headless_ua = Math.max(t.is_headless_ua, Number(/headless/i.test(request.headers.get('User-Agent') ?? '')))
  if (visit.lastPhoto && now - visit.lastPhoto.at < 10 * minute) {
    t.image_dhash_min_hamming = Math.min(t.image_dhash_min_hamming, visit.lastPhoto.distance)
    t.desc_duplicate_jaccard = Math.max(t.desc_duplicate_jaccard, visit.lastPhoto.overlap)
  }
  const score = scoreFraud(t, fraudModel)
  const timestamp = new Date(now).toISOString()
  if (score.status === 'blocked') book.blocked++
  if (csr) {
    const result = await campaignResult(book, csr, score, timestamp)
    if (result.committed) await db.put('campaign:' + result.allocation_id, { campaign: csr, ...result })
    if (result.committed || score.status === 'blocked') await db.put('book:v2', book)
    return reply(result)
  }
  const result = pledgeResult(book, p, score, !!refKey && !repeated, timestamp)
  if (!result) return reply({ error: 'Care goal reached. Refresh the board.' }, 409)
  if (refKey && score.status === 'approved' && !repeated) visit.matched[refKey] = now
  await db.put(key, visit)
  const ms = Number(request.headers.get('X-Inference-Ms') ?? NaN)
  if (Number.isFinite(ms) && ms >= 0 && ms < 120000) { book.ms += ms; book.samples++ }
  await db.put('book:v2', book)
  await db.put('pledge:' + result.pledge_id, { ...result, pet_id: p.pet_id, tier_id: p.tier_id, referral_code: p.referral_code })
  return reply(result)
}
