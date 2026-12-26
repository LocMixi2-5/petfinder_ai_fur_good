import catalog from '../../web/public/models/twin_catalog.json'
import { currency, receiptHash, type Campaign, type CsrResult, type LedgerState, type Result,
  type Balances, type Pledge } from '../../web/src/core/contract'
import { applyGiftWithSpillover, balances, comparePlans, milestoneState, money, summarize } from '../../web/src/core/mmas'
import type { Pet } from '../../web/src/core/twins'

export const pets = catalog as Pet[]
const initial = balances(pets)
const config = currency.default_csr_pool
export type Verdict = Pick<Result, 'fraud_score' | 'status'>
export interface Book {
  delta: Balances
  pool: LedgerState['csr_pool']
  updated: string
  direct: number
  gross: number
  blocked: number
  ms: number
  samples: number
}

export function emptyBook(): Book {
  const { focus_region, focus_milestone_types, ...defaults } = config
  return { delta: Object.fromEntries(pets.map(p => [p.pet_id, 0])),
    pool: { ...defaults, remaining_myr: config.initial_budget_myr, total_matched_myr: 0, milestones_completed: 0 },
    updated: new Date(0).toISOString(), direct: 0, gross: 0, blocked: 0, ms: 0, samples: 0 }
}

export function snapshot(book: Book): LedgerState {
  const end = balances(pets, book.delta)
  const stats = summarize(pets, initial, end)
  return {
    pet_raised_myr: book.delta,
    completed_milestones_by_pet: Object.fromEntries(pets.map(p =>
      [p.pet_id, milestoneState(p.milestones, end[p.pet_id]).completed_count])),
    csr_pool: book.pool, updated_at_utc: book.updated,
    global_stats: {
      total_net_shelter_myr: money(Object.values(book.delta).reduce((a,b) => a+b, 0)),
      completed_milestones_total: stats.completed_milestones,
      unique_high_risk_pets_funded: stats.high_risk_pets_supported,
      gini_current: stats.gini, stranded_myr: stats.stranded_myr, overfunded_myr: stats.overfunded_myr,
    },
  }
}

function record(book: Book, end: Balances, timestamp: string) {
  for (const id of Object.keys(end)) book.delta[id] = money(end[id] - initial[id])
  book.updated = timestamp
}

export function pledgeResult(book: Book, p: Pledge, score: Verdict, referral: boolean, timestamp: string): Result | null {
  const approved = score.status === 'approved'
  const split = currency.allocation_split
  const share = (pct: number) => approved ? money(p.amount_myr * pct / 100) : 0
  const net = share(split.shelter_or_rescuer_pct)
  const end = balances(pets, book.delta)
  const pool = book.pool
  const target = pets.find(pet => pet.pet_id === p.pet_id)!
  const active = milestoneState(target.milestones, end[p.pet_id]).active_milestone
  const room = money(pets.reduce((sum,pet) => sum + pet.care_goal_myr - end[pet.pet_id], 0))
  // Never charge even a simulated gift that cannot be fully assigned.
  if (approved && (!active || room < net)) return null
  const matching = approved && p.apply_csr_match !== false && config.focus_milestone_types.includes(active.id)
  const match = matching ? money(Math.min(p.amount_myr * pool.match_ratio, pool.max_match_per_pledge_myr,
    pool.remaining_myr, room - net)) : 0
  const lines = applyGiftWithSpillover(pets, end, p.pet_id, money(net + match))
  const count = lines.filter(a => a.completed_now).length
  if (approved) {
    record(book, end, timestamp)
    book.gross = money(book.gross + p.amount_myr)
    pool.remaining_myr = money(pool.remaining_myr - match)
    pool.total_matched_myr = money(pool.total_matched_myr + match)
    if (match) pool.milestones_completed += count
  }
  return { pledge_id: crypto.randomUUID(), ...score, sponsor_match_myr: approved && referral ? 2 : 0,
    csr_match_myr: match, completed_milestones_count: count,
    allocations: lines.map(({ display_name, state_name, ...rest }) => rest),
    receipt: { shelter_share_myr: net, platform_share_myr: share(split.petfinder_platform_ops_pct),
      gateway_est_myr: share(split.payment_gateway_est_pct), timestamp_utc: timestamp },
  }
}

export async function campaignResult(book: Book, c: Campaign, score: Verdict, timestamp_utc: string): Promise<CsrResult> {
  const approved = score.status === 'approved'
  const { end, net, unspent, mmas_plan, baseline_static_65_35, lift_vs_static } =
    comparePlans(pets, balances(pets, book.delta), approved ? c : { ...c, budget_myr: 0 })
  const committed = approved && c.commit_to_ledger
  const gross = approved ? c.budget_myr : 0
  const result = {
    allocation_id: crypto.randomUUID(), ...score, committed,
    split: { gross_budget_myr: gross, shelter_92pct_myr: net, platform_8pct_myr: money(gross - net), gateway_0pct_myr: 0 },
    mmas_plan, baseline_static_65_35, lift_vs_static, timestamp_utc,
  }
  const receipt_hash_sha256 = await receiptHash(c, result)
  if (committed) {
    if (c.mode === 'match_pool_topup') {
      // Both plans are projections. No care is attributed until a donor draws the match.
      book.pool.remaining_myr = money(book.pool.remaining_myr + net)
      book.updated = timestamp_utc
    } else {
      book.direct = money(book.direct + net - unspent)
      record(book, end, timestamp_utc)
    }
  }
  return { ...result, receipt_hash_sha256 }
}
