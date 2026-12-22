import { fraud } from './contract'
import { predict, type Model } from './trees'

export const validHash = (hash: unknown): hash is string => typeof hash === 'string' && /^[a-f\d]{16}$/i.test(hash)

export function dHash(gray: ArrayLike<number>) {
  if (gray.length !== 72) throw new Error('Expected a 9 × 8 grayscale image')
  let bits = 0n
  for (let i = 0; i < 72; i++) {
    if (i % 9 !== 8) bits = (bits << 1n) | BigInt(gray[i + 1] > gray[i])
  }
  return bits.toString(16).padStart(16, '0')
}

export function hamming(a: string, b: string) {
  if (!validHash(a) || !validHash(b)) throw new Error('Expected two 64-bit hashes')
  let diff = BigInt('0x' + a) ^ BigInt('0x' + b)
  let bits = 0
  while (diff) {
    diff &= diff - 1n
    bits++
  }
  return bits
}

export function jaccard(a: string[], b: string[]) {
  if (!a.length || !b.length) return 0
  const lhs = new Set(a)
  const union = new Set([...lhs, ...b])
  return (lhs.size + new Set(b).size - union.size) / union.size
}

export function decision(p: number) {
  if (!Number.isFinite(p) || p < 0 || p > 1) throw new Error('Invalid fraud probability')
  if (p >= fraud.thresholds.block_gte) return 'blocked'
  if (p >= fraud.thresholds.allow_lt) return 'challenged'
  return 'approved'
}

export function scoreFraud(telemetry: Record<string, number>, model: Model) {
  const { calibrated } = predict(model, fraud.feature_order, telemetry)
  return { status: decision(calibrated), fraud_score: calibrated } as const
}
