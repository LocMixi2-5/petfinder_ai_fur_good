import { milestoneState, mmasScore } from './mmas'
import { twins, clamp } from './contract'

export interface Pet {
  pet_id: string
  display_name: string
  species: 'Cat' | 'Dog'
  breed_label: string
  age_months: number
  region: string
  milestones: { id: string; label: string; cost_myr: number; care_days: number }[]
  state_id: number
  state_name: string
  rescuer_type: string
  vaccinated: number
  dewormed: number
  sterilized: number
  health: number
  unadopted_risk_p4: number
  care_goal_myr: number
  care_raised_myr: number
  pawpularity_score: number
  emb_index: number
  emb_scale: number
  avatar_svg_seed: string
}

export type Match = Pet & { similarity: number; rank: number }

export function normalize(embedding: Float32Array) {
  const norm = Math.hypot(...embedding)
  if (!Number.isFinite(norm) || norm === 0) throw new Error('Invalid embedding')
  return embedding.map(x => x / norm)
}

export function rankTwins(query: Float32Array, index: Int8Array, catalog: Pet[], species: Pet['species'], stateId = 0, gift = 22.5) {
  const dim = twins.embedding_dim
  if (index.length !== dim * catalog.length || query.length !== dim) throw new Error('Twin index size mismatch')
  const unit = normalize(query)
  return catalog.filter(p => p.species === species && (!stateId || stateId === p.state_id)).map(pet => {
    let dot = 0
    let squared = 0
    const start = pet.emb_index * dim
    for (let i = 0; i < dim; i++) {
      const v = index[start + i] * pet.emb_scale
      dot += v * unit[i]
      squared += v * v
    }
    if (!(squared > 0) || !(pet.emb_scale > 0)) throw new Error('Invalid twin vector')
    const similarity = clamp(dot / Math.sqrt(squared), -1, 1)
    const state = milestoneState(pet.milestones, pet.care_raised_myr)
    const rank = mmasScore(pet.unadopted_risk_p4, state, gift, similarity, twins.mmas_allocation.params.eta_visual_sim_dedication)
    return { ...pet, similarity, rank }
  }).filter(p => p.rank >= 0).sort((a, b) => b.rank - a.rank)
}

export function petImage(pet: Pet) {
  return '/pets/' + encodeURIComponent(pet.avatar_svg_seed) + '.jpg'
}
