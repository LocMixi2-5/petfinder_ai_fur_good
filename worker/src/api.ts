import pets from '../../web/public/models/twin_catalog.json'
import fraudModel from '../../web/public/models/fraud_lgbm.json'
import { api, currency, fraud, type Pledge, type Result, type Metrics } from '../../web/src/core/contract'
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
type Totals = { myr: number; funded: string[]; blocked: number; ms: number; samples: number }
const empty = (): Totals => ({ myr: 0, funded: [], blocked: 0, ms: 0, samples: 0 })
const [pledge, check, impact] = api.endpoints
export const limit = 30
const minute = 60_000
const reply = (data: unknown, status = 200, headers: Record<string,string> = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
const bad = () => reply({ error: 'Invalid request' }, 400)

function validPledge(p: Pledge) {
  const tier = currency.tiers.find(t => t.id === p.tier_id)
  const t = p.telemetry
  return tier && tier.amount_myr === p.amount_myr && pets.some(pet => pet.pet_id === p.pet_id) &&
    currency.payment_methods_simulated.includes(p.payment_method) &&
    (p.referral_code === null || (typeof p.referral_code === 'string' && /^[a-z0-9_-]{1,48}$/i.test(p.referral_code))) &&
    t && fraud.feature_order.every(k => Number.isFinite(t[k]) && t[k] <= 1e7 &&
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
  const totals = await db.get<Totals>('impact') ?? empty()
  if (endpoint === impact) {
    return reply({
      total_simulated_myr: totals.myr, high_risk_pets_funded: totals.funded.length,
      blocked_bot_attempts: totals.blocked, avg_client_inference_ms: totals.samples ? Math.round(totals.ms / totals.samples) : 0,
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
  if (endpoint !== pledge) return bad()
  const p = body as unknown as Pledge
  if (!validPledge(p)) return bad()
  const t = { ...p.telemetry }
  const activeCodes = (codes: Record<string, number>) => Object.fromEntries(
    Object.entries(codes).filter(([, at]) => now - at < 1_440 * minute).slice(-512))
  visit.referrals = activeCodes(visit.referrals)
  visit.matched = activeCodes(visit.matched ?? {})
  const refKey = p.referral_code && 'ref:' + p.referral_code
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
  const approved = score.status === 'approved'
  if (refKey && approved && !repeated) visit.matched[refKey] = now
  await db.put(key, visit)
  const share = (pct: number) => approved ? Math.round(p.amount_myr * pct) / 100 : 0
  const split = currency.allocation_split
  const result: Result = {
    pledge_id: crypto.randomUUID(), ...score,
    sponsor_match_myr: approved && refKey && !repeated ? 2 : 0,
    receipt: {
      shelter_share_myr: share(split.shelter_or_rescuer_pct),
      platform_share_myr: share(split.petfinder_platform_ops_pct),
      gateway_est_myr: share(split.payment_gateway_est_pct),
      timestamp_utc: new Date(now).toISOString(),
    },
  }
  if (approved) {
    totals.myr += p.amount_myr
    const pet = pets.find(pet => pet.pet_id === p.pet_id)!
    if (pet.unadopted_risk_p4 > .4 && !totals.funded.includes(p.pet_id)) totals.funded.push(p.pet_id)
  }
  if (score.status === 'blocked') totals.blocked++
  const ms = Number(request.headers.get('X-Inference-Ms') ?? NaN)
  if (Number.isFinite(ms) && ms >= 0 && ms < 120000) { totals.ms += ms; totals.samples++ }
  await db.put('impact', totals)
  await db.put('pledge:' + result.pledge_id, { ...result, pet_id: p.pet_id, tier_id: p.tier_id, referral_code: p.referral_code })
  return reply(result)
}
