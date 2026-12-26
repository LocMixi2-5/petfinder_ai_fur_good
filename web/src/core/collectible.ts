import { adoption, currency } from './contract'
import { composition } from './vision'

export type Tier = typeof currency.tiers[number]

const traits: Record<string, string> = {
  'Subject Focus': 'Sharp Focus', Eyes: 'Expressive Eyes', Face: 'Clear Face', Near: 'Close-Up',
  Action: 'Action Pose', Accessory: 'Accessory', Group: 'Group Shot', Collage: 'Collage',
  Human: 'With Human', Occlusion: 'Peek-a-Boo', Info: 'Info Frame', Blur: 'Soft Bokeh',
}

const traitsMs = ['Fokus tajam','Mata berseri','Muka jelas','Jarak dekat','Beraksi','Aksesori','Berkumpulan','Kolaj','Bersama orang','Mengintai','Bingkai info','Bokeh lembut']

export function topTraits(flags: Record<string, number>, lang = 'en') {
  return composition.flag_names.slice().sort((a, b) => flags[b] - flags[a])
    .slice(0, 3).map(name => lang === 'ms' ? traitsMs[composition.flag_names.indexOf(name)] : traits[name] ?? name)
}

const regions: Record<string, [string, string]> = {
  Selangor: ['SEL', 'Klang Valley'], 'Kuala Lumpur': ['KUL', 'Klang Valley'],
  'Pulau Pinang': ['PNG', 'Northern Malaysia'], Perak: ['PRK', 'Northern Malaysia'],
  Kedah: ['KDH', 'Northern Malaysia'], Perlis: ['PLS', 'Northern Malaysia'],
  Johor: ['JHR', 'Southern Malaysia'], Melaka: ['MLK', 'Southern Malaysia'],
  'Negeri Sembilan': ['NSN', 'Central Malaysia'], Pahang: ['PHG', 'East Coast'],
  Kelantan: ['KTN', 'East Coast'], Terengganu: ['TRG', 'East Coast'],
  Sabah: ['SBH', 'East Malaysia'], Sarawak: ['SWK', 'East Malaysia'], Labuan: ['LBN', 'East Malaysia'],
}

export function regionFor(state: string) {
  const [code, region] = regions[state] ?? ['MY', 'Malaysia']
  return { code, region }
}

export function allocation(tier: Tier) {
  const split = currency.allocation_split
  const parts = [split.shelter_or_rescuer_pct, split.petfinder_platform_ops_pct, split.payment_gateway_est_pct]
  return parts.map(pct => ({ pct, amount: Math.round(tier.amount_myr * pct) / 100 }))
}

// The care estimate uses only the shelter's share, after platform and gateway costs.
export function careShare(tier: Tier) {
  const net = allocation(tier)[0].amount
  const cost = adoption.care_budget_rules_myr
  const foodDays = (monthly: number) => Math.round(30 * net / monthly)
  switch (tier.id) {
    case 'meals_week': return {
      title: 'Shelter Meals Share', stamp: 'STAPLE FOOD',
      description: `RM ${net} helps buy about ${foodDays(cost.base_monthly_food_cat)} days of meals for a shelter cat or ${foodDays(cost.base_monthly_food_dog)} days for a kampung dog.`,
    }
    case 'vax_deworm': return {
      title: 'Vax & Deworm Share', stamp: 'CARE SHARE',
      description: `RM ${net.toFixed(2)} goes toward deworming and a core vaccine, estimated at RM ${cost.vaccination_needed + cost.deworming_needed} together.`,
    }
    case 'spay_neuter': return {
      title: 'Spay / Neuter Share', stamp: 'TNR SHARE',
      description: `RM ${net} helps fund a spay or neuter procedure, estimated at RM ${cost.sterilization_cat} for a cat or RM ${cost.sterilization_dog} for a dog.`,
    }
    default: throw new Error('Unknown sponsorship tier')
  }
}
