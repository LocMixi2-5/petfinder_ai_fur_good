import contract from '../../../contracts/model_contract.json'

export const { currency, malaysia_states: states, worker_api: api } = contract
export const {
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
  referral_code: string | null
  telemetry: Record<string, number>
}
export interface Result {
  pledge_id: string
  status: 'approved' | 'challenged' | 'blocked'
  fraud_score: number
  sponsor_match_myr: number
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
}
