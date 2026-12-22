import { methods } from './analysis.js'

export const testOnly = ['chiSquare', 'gof', 'anova', 'permutation']

// The inference engine can compute a test and interval together. Use the same
// disclosure rule in the panel, saved reports and settings.
export function testing({ method, c, r, strata }) {
  if (testOnly.includes(method)) return true
  return c.test !== false && (!strata && r ? r.pValue != null : !method.startsWith('bootstrap'))
}

export const intervalNames = {
  oneT: 'One-sample t interval',
  oneZ: 'One-sample z interval',
  twoT: 'Welch’s t interval',
  pairedT: 'Paired t interval',
  oneProp: 'Wilson interval',
  binomial: 'Exact binomial interval',
  twoProp: 'Two-proportion interval',
}
export function resultTitle(a) {
  return (!testing(a) && intervalNames[a.method]) || methods[a.method][0]
}

export function checks(a) {
  const { method, r } = a
  if (testing(a)) return r
  // Wilson intervals don't use the expected counts under a null proportion.
  if (method === 'oneProp') return { assumptions: r.assumptions, warnings: [] }
  if (method === 'twoProp') {
    const sparse = r.tables[0].rows.some(([, n, k]) => Math.min(k, n - k) < 10)
    return {
      assumptions: [
        ...r.assumptions.slice(0, 2),
        'Use independent groups. The interval uses a separate proportion for each group.',
      ],
      warnings: sparse
        ? ['Some success or failure counts are small. The interval may be unreliable.']
        : [],
    }
  }
  return r
}
