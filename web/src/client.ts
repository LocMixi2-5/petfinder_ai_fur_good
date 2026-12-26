import { api, currency, type Campaign, type CsrResult, type LedgerState, type Duplicate, type Metrics, type Pledge, type Result } from './core/contract'

const [pledge, duplicate, metrics, ledger, csr] = api.endpoints
const started = performance.now()
let pointers = 0
document.addEventListener('pointermove', () => { pointers++ }, { passive: true })
document.addEventListener('pointerdown', () => { pointers++ }, { passive: true })
let requests: number[] = []

export function telemetry(amount: number, distance = 64, bot = false) {
  const now = performance.now()
  requests = requests.filter(t => now - t < 600000)
  const intervals = requests.slice(1).map((t, i) => t - requests[i])
  const mean = intervals.reduce((sum, v) => sum + v, 0) / intervals.length
  const variance = intervals.reduce((sum, v) => sum + (v - mean) ** 2, 0) / intervals.length
  return {
    requests_last_60s: bot ? 50 : requests.filter(t => now - t < 60000).length + 1,
    requests_last_10m: bot ? 210 : requests.length + 1,
    inter_arrival_cv: bot ? .01 : intervals.length > 1 && mean ? Math.sqrt(variance) / mean : 1,
    session_duration_sec: bot ? 1 : (now - started) / 1000,
    pointer_events_count: bot ? 0 : pointers,
    unique_referrals_per_ip_24h: bot ? 30 : 0,
    image_dhash_min_hamming: distance,
    desc_duplicate_jaccard: 0,
    pledge_amount_zscore: (amount - 19.25) / 12.25,
    is_headless_ua: Number(bot || /headless/i.test(navigator.userAgent)),
  }
}

async function send<T>(path: string, data?: unknown, ms?: number): Promise<T> {
  requests.push(performance.now())
  const response = await fetch(path, data ? {
    method: 'POST', body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', ...(ms === undefined ? {} : { 'X-Inference-Ms': String(ms) }) },
  } : {})
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(response.status === 409 ? 'Care goal reached. Refresh the board.' :
      response.status === 429 ? 'Too many requests. Try again in a minute.' : 'Demo service unavailable. Please retry.')
  }
  return response.json()
}

// Only short digests of three-word sets leave the browser.
async function shingles(description: string) {
  const words = description.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return Promise.all(words.slice(0, Math.min(64, Math.max(0, words.length - 2))).map(async (_, i) => {
    const bytes = new TextEncoder().encode(words.slice(i, i + 3).join(' '))
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    return Array.from(digest.slice(0, 8), v => v.toString(16).padStart(2, '0')).join('')
  }))
}

export const getMetrics = () => send<Metrics>(metrics.path)
export async function checkPhoto(hash: string, description: string) {
  return send<Duplicate>(duplicate.path, { dhash_hex: hash, desc_shingles: await shingles(description) })
}
export function simulate(pet_id: string, tier: typeof currency.tiers[number], payment_method: string,
  ms?: number, sample = telemetry(tier.amount_myr), apply_csr_match = true) {
  const ref = new URLSearchParams(location.search).get('ref')
  const data: Pledge = { pet_id, tier_id: tier.id, amount_myr: tier.amount_myr, payment_method,
    referral_code: ref && /^[a-z0-9_-]{1,48}$/i.test(ref) ? ref : null,
    apply_csr_match, telemetry: sample }
  return send<Result>(pledge.path, data, ms)
}

export const getLedger = () => send<LedgerState>(ledger.path)
export const allocate = (campaign: Campaign) => send<CsrResult>(csr.path, {
  ...campaign, telemetry: telemetry(campaign.budget_myr),
})
