import { adoption, sigmoid } from './contract'

type Leaf = { leaf_value: number; leaf_count?: number }
interface Split {
  split_feature: number
  threshold: number | string
  decision_type: string
  default_left: boolean
  missing_type?: string
  internal_count?: number
  left_child: Tree
  right_child: Tree
}
type Tree = Leaf | Split
interface Knots { knots_x: number[]; knots_y: number[]; method?: string }
export interface Model {
  feature_names: string[]
  tree_info: { tree_structure: Tree }[]
  objective?: string
  calibration?: Knots
  regional_calibration?: { regions?: Partial<Record<'klang_valley' | 'other_states', Knots>> }
  demo?: boolean
}

export function isotonic(x: number, { knots_x: xs, knots_y: ys, method }: Knots) {
  if ((method !== undefined && method !== 'isotonic_piecewise_linear') || !Number.isFinite(x) || !xs.length ||
      xs.length !== ys.length || xs.some((v, i) => !Number.isFinite(v) || !Number.isFinite(ys[i]) ||
        ys[i] < 0 || ys[i] > 1 || (i > 0 && (v <= xs[i - 1] || ys[i] < ys[i - 1])))) {
    throw new Error('Invalid isotonic calibration')
  }
  const hi = xs.findIndex(v => x <= v)
  if (hi < 0) return ys[ys.length - 1]
  if (hi === 0) return ys[0]
  const fraction = (x - xs[hi - 1]) / (xs[hi] - xs[hi - 1])
  return ys[hi - 1] + fraction * (ys[hi] - ys[hi - 1])
}

function goesLeft(node: Split, values: number[]) {
  const v = values[node.split_feature]
  if (node.decision_type === '==') {
    return v >= 0 && String(node.threshold).split('||').includes(String(Math.trunc(v)))
  }
  if (node.decision_type !== '<=') throw new Error('Unsupported split')
  if (Number.isNaN(v) && node.missing_type === 'None') return 0 <= Number(node.threshold)
  if (Number.isNaN(v) || (v === 0 && node.missing_type === 'Zero')) return node.default_left
  return v <= Number(node.threshold)
}

function leafValue(tree: Tree, values: number[]) {
  while ('split_feature' in tree) tree = goesLeft(tree, values) ? tree.left_child : tree.right_child
  return tree.leaf_value
}

export function predict(model: Model, order: string[], features: Record<string, number>) {
  if (order.length !== model.feature_names.length || order.some((name, i) => name !== model.feature_names[i])) {
    throw new Error('Model feature order differs from the contract')
  }
  const values = order.map(name => {
    if (typeof features[name] !== 'number') throw new Error('Missing feature ' + name)
    return features[name]
  })
  // dump_model already incorporates shrinkage and the initial bias into its leaves.
  const margin = model.tree_info.reduce((sum, { tree_structure }) => sum + leafValue(tree_structure, values), 0)
  const slope = Number(model.objective?.match(/sigmoid:([\d.e+-]+)/)?.[1] ?? 1)
  if (!Number.isFinite(margin * slope)) throw new Error('Invalid model result')
  const raw = sigmoid(margin * slope)
  const region = adoption.regional_calibration.klang_valley_state_ids.includes(features.State)
    ? 'klang_valley' : 'other_states'
  const local = model.regional_calibration?.regions?.[region]
  const curve = local ?? model.calibration
  return { margin, raw, calibrated: curve ? isotonic(raw, curve) : raw, values,
    calibration_region: local ? region : 'global' }
}

type Branch = { known: number; unknown: number }
const count = (node: Tree) => ('leaf_value' in node ? node.leaf_count : node.internal_count) ?? 1

// Exact path-dependent Shapley values in raw margin units. For each leaf,
// combine repeated splits on a feature, then average over predecessor sets
// of each size. The recurrence stores means, so no factorials are needed.
export function explain(model: Model, values: number[]) {
  const contributions = values.map(() => 0)
  const path = new Map<number, Branch>()
  let baseline = 0
  function visit(node: Tree) {
    if ('leaf_value' in node) {
      const branches = [...path]
      baseline += branches.reduce((p, [, b]) => p * b.unknown, node.leaf_value)
      for (const [i, current] of branches) {
        const means = [1]
        for (const [j, b] of branches) {
          if (i === j) continue
          const n = means.length
          for (let k = n; k >= 0; --k) {
            means[k] = ((n - k) * b.unknown * (means[k] ?? 0) + k * b.known * (means[k - 1] ?? 0)) / n
          }
        }
        contributions[i] += node.leaf_value * (current.known - current.unknown)
          * means.reduce((sum, m) => sum + m, 0) / means.length
      }
      return
    }
    const i = node.split_feature
    const previous = path.get(i)
    const left = goesLeft(node, values)
    const total = count(node.left_child) + count(node.right_child)
    for (const child of [node.left_child, node.right_child]) {
      path.set(i, {
        known: (previous?.known ?? 1) * Number(left === (child === node.left_child)),
        unknown: (previous?.unknown ?? 1) * count(child) / total,
      })
      visit(child)
    }
    if (previous) path.set(i, previous)
    else path.delete(i)
  }
  for (const tree of model.tree_info) visit(tree.tree_structure)
  return { baseline, contributions }
}
