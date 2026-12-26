import { currency, twins, type Allocation, type Balances, type Campaign, type Filters, type Summary } from './contract'
import type { Pet } from './twins'

const params = twins.mmas_allocation.params
export const money = (x: number) => Math.round(x * 100) / 100
const six = (x: number) => Math.round(x * 1e6) / 1e6
const four = (x: number) => Math.round(x * 1e4) / 1e4

export function milestoneState(steps: Pet['milestones'], raised: number) {
  let paid = Math.max(0, raised), count = 0, days = 0
  const goal = steps.reduce((sum, m) => sum + m.cost_myr, 0)
  for (const step of steps) {
    if (paid + 1e-9 < step.cost_myr) break
    paid = Math.max(0, paid - step.cost_myr)
    days += step.care_days
    count++
  }
  const active = steps[count] ?? null
  if (!active) paid = 0
  return {
    completed_count: count, completed_care_days: days, total_goal_myr: goal,
    remaining_total_myr: Math.max(0, goal - raised), active_index: active ? count : null,
    active_milestone: active, active_paid_myr: six(paid),
    active_remaining_myr: active ? six(active.cost_myr - paid) : 0,
    active_progress: active ? paid / active.cost_myr : 0, stranded_myr: six(paid),
    overfunded_myr: six(Math.max(0, raised - goal)),
  }
}

export function mmasScore(risk: number, state: ReturnType<typeof milestoneState>, gift: number,
  cosine = 0, eta = params.eta_visual_sim_board) {
  if (!state.active_milestone) return -1e9
  const need = Math.max(1e-6, state.active_remaining_myr)
  const base = params.alpha_risk * risk + params.beta_progress * state.active_progress
    + params.gamma_completion_fraction * Math.min(1, gift / need)
    + params.delta_finish_bonus * Number(gift + 1e-9 >= need)
  return base / (1 + params.lambda_anti_starve * state.completed_count) + eta * Math.max(0, cosine)
}

// The API stores deltas. All calculations below use absolute balances.
export function balances(pets: Pet[], deltas: Balances = {}): Balances {
  return Object.fromEntries(pets.map(p => [p.pet_id, money(p.care_raised_myr + (deltas[p.pet_id] ?? 0))]))
}

export function eligible(p: Pet, filters: Filters, activeId: string) {
  const { region_filter: region, species_filter: species, milestone_focus: focus } = filters
  return (region === 'all' || p.region === region || String(p.state_id) === region)
    && (species === 'all' || p.species === species) && (focus === 'all' || focus === activeId)
}

export function rankBoard(pets: Pet[], raised: Balances, gift = 22.5) {
  return pets.map(pet => {
    const state = milestoneState(pet.milestones, raised[pet.pet_id])
    return { pet, state, score: mmasScore(pet.unadopted_risk_p4, state, gift) }
  }).filter(row => row.state.active_milestone).sort((a, b) => b.score - a.score)
}

interface Limits {
  ceilings?: Balances
  similarities?: Balances
  eta?: number
}

// Consume exactly one active milestone at a time. The selected pet gets first
// refusal only. Re-score the remaining gift after every completion or cap.
export function applyGiftWithSpillover(pets: Pet[], raised: Balances, first: string | null, gift: number,
  { ceilings, similarities, eta }: Limits = {}) {
  const allocations: Allocation[] = []
  let left = six(gift)
  while (left > 1e-6) {
    let best: Pet | undefined, score = -Infinity, chunk = 0
    for (const pet of pets) {
      const id = pet.pet_id
      const room = (ceilings?.[id] ?? pet.care_goal_myr) - raised[id]
      if (room <= 1e-6) continue
      const st = milestoneState(pet.milestones, raised[id])
      if (!st.active_milestone) continue
      const value = mmasScore(pet.unadopted_risk_p4, st, left, similarities?.[id], eta)
      if (id === first || value > score) {
        best = pet
        chunk = Math.min(left, st.active_remaining_myr, room)
        score = value
        if (id === first) break
      }
    }
    if (!best || chunk <= 1e-6) break
    const { pet_id, display_name, state_name } = best
    const st = milestoneState(best.milestones, raised[pet_id])
    const active = st.active_milestone
    raised[pet_id] = six(raised[pet_id] + chunk)
    left = six(left - chunk)
    allocations.push({ pet_id, display_name, state_name, milestone_id: active.id, milestone_label: active.label,
      applied_myr: money(chunk), completed_now: chunk + 1e-6 >= st.active_remaining_myr,
      new_pet_raised_myr: money(raised[pet_id]) })
    first = null
  }
  return allocations
}

function gini(values: number[]) {
  const sorted = values.map(x => Math.max(0, x)).sort((a,b) => a-b)
  const sum = sorted.reduce((a,b) => a+b, 0)
  if (sum <= 1e-12) return 0
  const weighted = sorted.reduce((w,x,i) => w + (2*i+1-sorted.length)*x, 0)
  return four(weighted / (sorted.length * sum))
}

export function summarize(pets: Pet[], start: Balances, end: Balances): Summary {
  const stats = { completed_milestones: 0, high_risk_milestones: 0, unique_pets_supported: 0,
    high_risk_pets_supported: 0, care_days_funded: 0, gini: 0, stranded_myr: 0, overfunded_myr: 0 }
  const deltas = pets.map(p => {
    const id = p.pet_id
    const a = milestoneState(p.milestones, start[id]), b = milestoneState(p.milestones, end[id])
    const count = b.completed_count - a.completed_count
    const supported = Number(end[id] - start[id] > 1e-6)
    stats.completed_milestones += count
    stats.unique_pets_supported += supported
    if (p.unadopted_risk_p4 >= .4) {
      stats.high_risk_milestones += count
      stats.high_risk_pets_supported += supported
    }
    stats.care_days_funded += b.completed_care_days - a.completed_care_days
    stats.stranded_myr += b.stranded_myr
    stats.overfunded_myr += b.overfunded_myr
    return end[id] - start[id]
  })
  return { ...stats, gini: gini(deltas), stranded_myr: money(stats.stranded_myr), overfunded_myr: money(stats.overfunded_myr) }
}

export function comparePlans(pets: Pet[], start: Balances, c: Campaign) {
  const net = money(c.budget_myr * currency.csr_allocation_split.shelter_or_rescuer_pct / 100)
  const cap = money(net * c.max_share_per_pet)
  const pool: Pet[] = []
  const ceilings: Balances = {}, baselineLimits: Balances = {}
  for (const pet of pets) {
    const id = pet.pet_id
    const state = milestoneState(pet.milestones, start[id])
    if (!eligible(pet, c, state.active_milestone?.id)) continue
    pool.push(pet)
    // A focused campaign stops at the end of the selected type for both strategies.
    baselineLimits[id] = c.milestone_focus === 'all' ? pet.care_goal_myr : money(start[id] + state.active_remaining_myr)
    ceilings[id] = Math.min(baselineLimits[id], money(start[id] + cap))
  }
  const end = { ...start }, baseline = { ...start }
  const allocations: Allocation[] = []
  let left = net
  while (left > 0) {
    const step = applyGiftWithSpillover(pool, end, null, Math.min(25, left), { ceilings })
    if (!step.length) break
    allocations.push(...step)
    left = money(left - step.reduce((sum,a) => sum + a.applied_myr, 0))
  }
  // Reference static 65/35 with constant similarity ranks by risk alone, uncapped.
  let rest = net
  const ranked = [...pool].sort((a,b) => b.unadopted_risk_p4 - a.unadopted_risk_p4 ||
    (a.pet_id < b.pet_id ? 1 : -1))
  for (const { pet_id: id } of ranked) {
    const amount = Math.min(rest, baselineLimits[id] - baseline[id])
    baseline[id] = money(baseline[id] + amount)
    rest = money(rest - amount)
    if (rest <= 0) break
  }
  const stats = summarize(pool, start, end), base = summarize(pool, start, baseline)
  const extra = stats.completed_milestones - base.completed_milestones
  return { end, net, eligibleCount: pool.length, unspent: left, mmas_plan: {
    ...stats, allocations: allocations.map(({ new_pet_raised_myr, ...line }) => line),
  }, baseline_static_65_35: base, lift_vs_static: {
    extra_milestones: extra, extra_milestones_pct: base.completed_milestones ? money(100 * extra / base.completed_milestones) : 0,
    stranded_saved_myr: money(base.stranded_myr - stats.stranded_myr), gini_reduction: four(base.gini - stats.gini),
  } }
}
