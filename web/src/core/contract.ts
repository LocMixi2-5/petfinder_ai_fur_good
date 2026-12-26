import contract from '../../../contracts/model_contract.json'

export const { currency, malaysia_states: states, worker_api: api } = contract
export const {
  model_0_pet_ood_gate: gate,
  model_1_vision_onnx: vision,
  model_2_rescue_twin_index: twins,
  model_3_adoption_risk_lgbm: adoption,
  model_4_fraud_shield: fraud,
} = contract.models

export const artifactUrl = (path: string) => path.replace(/^web\/public\//, '/')
export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
export const sigmoid = (value: number) => 1 / (1 + Math.exp(-value))
export const usd = (myr: number) => (Math.round(myr * currency.fx_usd_per_myr * 100) / 100).toFixed(2)
export const percent = (fraction: number) => Math.round(100 * fraction) + '%'

export interface Pledge {
  pet_id: string
  tier_id: string
  amount_myr: number
  payment_method: string
  apply_csr_match?: boolean
  referral_code: string | null
  telemetry: Record<string, number>
}
export interface Result {
  pledge_id: string
  status: 'approved' | 'challenged' | 'blocked'
  fraud_score: number
  sponsor_match_myr: number
  csr_match_myr: number
  completed_milestones_count: number
  allocations: Omit<Allocation, 'display_name' | 'state_name'>[]
  receipt: { shelter_share_myr: number; platform_share_myr: number; gateway_est_myr: number; timestamp_utc: string }
}
export interface Duplicate {
  is_duplicate: boolean
  min_hamming: number
  matched_pet_id: string | null
}
export interface Metrics {
  total_simulated_myr: number
  high_risk_pets_funded: number
  blocked_bot_attempts: number
  avg_client_inference_ms: number
  completed_milestones_total: number
  csr_allocated_myr: number
  csr_pool_remaining_myr: number
}

export type Balances = Record<string, number>
export interface Allocation {
  pet_id: string
  display_name: string
  state_name: string
  milestone_id: string
  milestone_label: string
  applied_myr: number
  completed_now: boolean
  new_pet_raised_myr: number
}
export interface LedgerState {
  pet_raised_myr: Balances
  completed_milestones_by_pet: Balances
  csr_pool: Omit<typeof currency.default_csr_pool, 'focus_region' | 'focus_milestone_types'> & {
    remaining_myr: number
    total_matched_myr: number
    milestones_completed: number
  }
  global_stats: {
    total_net_shelter_myr: number
    completed_milestones_total: number
    unique_high_risk_pets_funded: number
    gini_current: number
    stranded_myr: number
    overfunded_myr: number
  }
  updated_at_utc: string
}
export interface Filters {
  region_filter: string
  species_filter: 'Dog' | 'Cat' | 'all'
  milestone_focus: string
}
export interface Campaign extends Filters {
  sponsor_name: string
  budget_myr: number
  mode: 'direct_milestones' | 'match_pool_topup'
  max_share_per_pet: number
  commit_to_ledger: boolean
}
export interface Summary {
  completed_milestones: number
  high_risk_milestones: number
  unique_pets_supported: number
  high_risk_pets_supported: number
  care_days_funded: number
  gini: number
  stranded_myr: number
  overfunded_myr: number
}
export interface CsrResult extends Pick<Result, 'status' | 'fraud_score'> {
  allocation_id: string
  receipt_hash_sha256: string
  committed: boolean
  split: { gross_budget_myr: number; shelter_92pct_myr: number; platform_8pct_myr: number; gateway_0pct_myr: number }
  mmas_plan: Summary & { allocations: Omit<Allocation, 'new_pet_raised_myr'>[] }
  baseline_static_65_35: Summary
  lift_vs_static: { extra_milestones: number; extra_milestones_pct: number; stranded_saved_myr: number; gini_reduction: number }
  timestamp_utc: string
}

// Explicit field order makes the sponsor and constraints part of the verifiable receipt.
export function receiptCampaign(c: Campaign): Campaign {
  return {
    sponsor_name: c.sponsor_name, budget_myr: c.budget_myr, mode: c.mode,
    region_filter: c.region_filter, species_filter: c.species_filter, milestone_focus: c.milestone_focus,
    max_share_per_pet: c.max_share_per_pet, commit_to_ledger: c.commit_to_ledger,
  }
}

export async function receiptHash(c: Campaign, result: Omit<CsrResult, 'receipt_hash_sha256'>) {
  const campaign = receiptCampaign(c)
  const bytes = new TextEncoder().encode(JSON.stringify({ campaign, result }))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, x => x.toString(16).padStart(2, '0')).join('')
}
