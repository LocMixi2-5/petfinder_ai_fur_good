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
  Type: 'Say whether this pet gets along with cats or dogs.',
  Age: 'Describe how much play, rest and exercise this pet needs each day.',
  Breed1: 'Describe the pet’s size and habits. Add the breed only if you know it.',
  Breed2: 'If you are unsure of the breed mix, say so.',
  Gender: 'Check that the sex listed for each pet is correct.',
  Color1: 'Use daylight to show the pet’s true coat colour.',
  Color2: 'Show the pet’s markings in a clear side photo.',
  Color3: 'Point out a special marking that helps people recognise this pet.',
  MaturitySize: 'Tell families how big this pet may grow.',
  FurLength: 'Tell adopters how often to brush the pet’s coat.',
  Vaccinated: 'List the vaccines already given and when the next one is due.',
  Dewormed: 'Add the date of the last worm treatment if you know it.',
  Sterilized: 'Say whether the pet has been spayed or neutered.',
  Health: 'List any care the pet needs and when the next vet visit is due.',
  Quantity: 'Say whether these pets need to stay together.',
  Fee: 'Explain what the adoption fee covers.',
  State: 'Tell people where they can meet the pet and how to book a visit.',
  VideoAmt: 'Add a short video of the pet playing or resting.',
  PhotoAmt: 'Show the pet’s face, whole body and a favourite activity.',
  desc_char_len: 'Start with one short sentence about what makes this pet special.',
  desc_word_count: 'Describe the pet’s habits, ideal home and how to arrange a visit.',
  desc_sentiment_score: 'Share a warm, honest story about this pet.',
  desc_sentiment_magnitude: 'Give an example of how the pet acts around new people.',
  is_free: 'Say which costs the new family will need to cover.',
  is_mixed_breed: 'Tell adopters what you know about the pet’s background.',
  medical_unmet_count: 'List the care already given and what the pet still needs.',
  pawpularity_est: 'Take the main photo at the pet’s eye level in soft daylight.',
  eyes_prob: 'Choose a photo that clearly shows the pet’s eyes.',
  blur_prob: 'Hold the camera steady and take another photo in bright light.',
  face_prob: 'Use a photo where the pet’s whole face is easy to see.',
}

export function evaluate(listing: Listing, photo: Diagnostics, trees: Model) {
  if (!trees.calibration) throw new Error('Adoption model needs calibration knots')
  const order = adoption.feature_order
  const { raw, calibrated, calibration_region, values } = predict(trees, order, listingFeatures(listing, photo))
  const { contributions } = explain(trees, values)
  // A single binary probability cannot identify mean duration. This is a planning proxy.
  const days = Math.round(30 + 90 * calibrated)
  const factors = order.map((feature, i) => ({
    feature, contribution: contributions[i],
    action_tip: actions[feature] ?? 'Add a detail that will help a family decide if this pet suits their home.',
  })).filter(f => Math.abs(f.contribution) > 1e-8)
    .sort((a, b) => b.contribution - a.contribution).slice(0, 3)
  return {
    raw_prob_p4: raw, calibrated_prob_p4: calibrated, calibration_region,
    risk_tier: calibrated < .2 ? 'LOW' : calibrated > .4 ? 'HIGH' : 'MODERATE',
    expected_shelter_days: days,
    itemized_care_goal_myr: budget(listing, days),
    top_risk_factors: factors,
  }
}
