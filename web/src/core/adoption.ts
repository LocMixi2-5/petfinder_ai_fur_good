import { adoption } from './contract'
import { explain, predict, type Model } from './trees'

export type Listing = {
  Type: number; Age: number; Breed1: number; Breed2: number; Gender: number
  Color1: number; Color2: number; Color3: number; MaturitySize: number; FurLength: number
  Vaccinated: number; Dewormed: number; Sterilized: number; Health: number
  Quantity: number; Fee: number; State: number; VideoAmt: number; PhotoAmt: number
  description: string
}
export interface Diagnostics {
  score: number
  flags: Record<string, number>
}

export function listingFeatures(listing: Listing, photo: Diagnostics) {
  const { description, ...fields } = listing
  return {
    ...fields,
    desc_char_len: Array.from(description).length,
    desc_word_count: description.match(/\S+/g)?.length ?? 0,
    desc_sentiment_score: 0,
    desc_sentiment_magnitude: 0,
    is_free: Number(fields.Fee === 0),
    is_mixed_breed: Number(fields.Breed1 === 307 || fields.Breed2 !== 0),
    medical_unmet_count: [fields.Vaccinated, fields.Dewormed, fields.Sterilized].filter(x => x !== 1).length,
    pawpularity_est: photo.score,
    blur_prob: photo.flags.Blur,
    eyes_prob: photo.flags.Eyes,
    face_prob: photo.flags.Face,
  }
}

export function budget(fields: Listing, days: number) {
  const rules = adoption.care_budget_rules_myr
  const dog = fields.Type === 1
  const food = dog ? rules.base_monthly_food_dog : rules.base_monthly_food_cat
  const items = [{ item: 'Food', amount_myr: Math.ceil(days * food / 30), reason: days + ' days at RM ' + food + ' per month' }]
  function care(item: string, amount_myr: number, status: number) {
    if (status !== 1) items.push({ item, amount_myr, reason: status === 2 ? 'Listed as pending' : 'Unknown history · confirm first' })
  }
  care('Vaccination', rules.vaccination_needed, fields.Vaccinated)
  care('Deworming', rules.deworming_needed, fields.Dewormed)
  care('Sterilization', dog ? rules.sterilization_dog : rules.sterilization_cat, fields.Sterilized)
  if (fields.Health > 1) {
    const minor = fields.Health === 2
    items.push({ item: 'Vet care', amount_myr: minor ? rules.minor_injury_vet : rules.serious_injury_vet,
      reason: minor ? 'Minor injury' : 'Serious injury' })
  }
  return items
}

const actions: Record<string, string> = {
  Age: 'Describe energy level, temperament and the daily routine that suits this pet.',
  medical_unmet_count: 'Confirm care history and list which procedures still need sponsorship.',
  desc_word_count: 'Include personality, home needs and how to arrange a visit.',
  PhotoAmt: 'Show a clear portrait, a full-body view and a candid moment.',
  Health: 'Share the care plan and any follow-up appointments with potential adopters.',
  Fee: 'Explain what the adoption fee covers.',
  Quantity: 'Say whether these pets must stay together.',
  pawpularity_est: 'Try an eye-level cover photo in soft natural light.',
  eyes_prob: 'Choose a photo with both eyes clearly visible.',
  blur_prob: 'Retake the photo in bright light with a steady camera.',
  VideoAmt: 'Add a short video of everyday behavior.',
}

export function evaluate(listing: Listing, photo: Diagnostics, trees: Model) {
  if (!trees.calibration) throw new Error('Adoption model needs calibration knots')
  const order = adoption.feature_order
  const { raw, calibrated, values } = predict(trees, order, listingFeatures(listing, photo))
  const { contributions } = explain(trees, values)
  // A single binary probability cannot identify mean duration. This is a planning proxy.
  const days = Math.round(30 + 90 * calibrated)
  const factors = order.map((feature, i) => ({
    feature, contribution: contributions[i],
    action_tip: actions[feature] ?? 'Check this listing detail and add context for prospective adopters.',
  })).filter(f => Math.abs(f.contribution) > 1e-8)
    .sort((a, b) => b.contribution - a.contribution).slice(0, 3)
  return {
    raw_prob_p4: raw, calibrated_prob_p4: calibrated,
    risk_tier: calibrated < .2 ? 'LOW' : calibrated > .4 ? 'HIGH' : 'MODERATE',
    expected_shelter_days: days,
    itemized_care_goal_myr: budget(listing, days),
    top_risk_factors: factors,
  }
}
