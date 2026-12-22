import {
  betaCDF,
  chiSquareCDF,
  chiSquareSF,
  criticalValue,
  fSF,
  normalSF,
  tSF,
} from './distributions.js'

export const distributions = {
  normal: {
    name: 'Normal',
    fields: [
      ['mean', 'Mean (μ)', 0],
      ['sd', 'Std. deviation (σ)', 1],
    ],
    bounds: [-1.96, 1.96],
  },
  t: { name: 'Student’s t', fields: [['df', 'Degrees of freedom', 10]], bounds: [-2.23, 2.23] },
  chiSquare: { name: 'Chi-square', fields: [['df', 'Degrees of freedom', 5]], bounds: [1, 11.07] },
  f: {
    name: 'F',
    fields: [
      ['df1', 'Numerator df', 4],
      ['df2', 'Denominator df', 20],
    ],
    bounds: [0.3, 2.87],
  },
  uniform: {
    name: 'Uniform',
    fields: [
      ['min', 'Minimum', 0],
      ['max', 'Maximum', 10],
    ],
    bounds: [2, 8],
  },
  exponential: { name: 'Exponential', fields: [['rate', 'Rate (λ)', 1]], bounds: [0.5, 2] },
  binomial: {
    name: 'Binomial',
    fields: [
      ['n', 'Trials (n)', 10],
      ['p', 'Success chance (p)', 0.5],
    ],
    bounds: [3, 7],
  },
  geometric: { name: 'Geometric', fields: [['p', 'Success chance (p)', 0.25]], bounds: [1, 5] },
  poisson: { name: 'Poisson', fields: [['lambda', 'Mean count (λ)', 4]], bounds: [1, 7] },
}

function check(condition, message) {
  if (!condition) throw Error(message)
}

function number(value, label) {
  check(
    value != null && String(value).trim() !== '' && Number.isFinite(+value),
    'Enter a number for ' + label + '.',
  )
  return +value
}

// The plotted domain contains the bulk of the distribution. Probabilities
// and percentiles always use the full support, including tails off screen.
export function distribution(type, parameters) {
  const params = {}
  for (const [key, label] of distributions[type].fields) {
    params[key] = number(parameters[key], label)
    if (key.startsWith('df')) check(params[key] > 0, 'Degrees of freedom must be positive.')
  }
  const { mean, sd, df, df1, df2, min, max, rate, n, p, lambda } = params
  if (type === 'normal') {
    check(sd > 0, 'Standard deviation must be positive.')
    const z = (x) => (x - mean) / sd
    return {
      domain: [mean - 4 * sd, mean + 4 * sd],
      median: mean,
      below: (x) => normalSF(-z(x)),
      above: (x) => normalSF(z(x)),
      logHeight: (x) => -0.5 * z(x) ** 2,
    }
  }
  if (type === 't') {
    const limit = Math.min(9, Math.ceil(criticalValue(0.0005, Math.max(1, df))))
    return {
      domain: [-limit, limit],
      median: 0,
      below: (x) => tSF(-x, df),
      above: (x) => tSF(x, df),
      logHeight: (x) => (-(df + 1) / 2) * Math.log1p((x * x) / df),
    }
  }
  if (type === 'chiSquare') {
    const width = 4 * Math.sqrt(2 * df)
    return {
      domain: [Math.max(0, df - width), df + width],
      below: (x) => (x <= 0 ? 0 : chiSquareCDF(x, df)),
      above: (x) => (x <= 0 ? 1 : chiSquareSF(x, df)),
      logHeight: (x) => (df / 2 - 1) * Math.log(x) - x / 2,
    }
  }
  if (type === 'f') {
    const width = 4 * Math.sqrt(2 / df1 + 2 / df2)
    return {
      domain: [Math.max(0, 1 - width), Math.min(15, 1 + 1.5 * width)],
      below: (x) => (x <= 0 ? 0 : betaCDF(1 / (1 + df2 / (df1 * x)), df1 / 2, df2 / 2)),
      above: (x) => (x <= 0 ? 1 : fSF(x, df1, df2)),
      logHeight: (x) => (df1 / 2 - 1) * Math.log(x) - ((df1 + df2) / 2) * Math.log1p((x * df1) / df2),
    }
  }
  if (type === 'uniform') {
    check(min < max, 'The minimum must be less than the maximum.')
    return {
      domain: [min, max],
      below: (x) => Math.min(1, Math.max(0, (x - min) / (max - min))),
      above: (x) => Math.min(1, Math.max(0, (max - x) / (max - min))),
      logHeight: () => 0,
    }
  }
  if (type === 'exponential') {
    check(rate > 0, 'The rate must be positive.')
    return {
      domain: [0, 6 / rate],
      below: (x) => (x <= 0 ? 0 : -Math.expm1(-rate * x)),
      above: (x) => (x <= 0 ? 1 : Math.exp(-rate * x)),
      logHeight: (x) => -rate * x,
    }
  }
  if (type === 'geometric') {
    check(p > 0 && p <= 1, 'Success probability must be greater than 0 and at most 1.')
    const logFailure = Math.log1p(-p)
    const last = Math.max(5, Math.ceil(Math.log(0.005) / logFailure))
    check(Number.isSafeInteger(last), 'Choose a larger success probability.')
    return {
      discrete: true,
      domain: [0.5, last + 0.5],
      below: (k) => (k < 1 ? 0 : -Math.expm1(k * logFailure)),
      above: (k) => (k <= 1 ? 1 : Math.exp((k - 1) * logFailure)),
    }
  }
  if (type === 'binomial') {
    check(Number.isSafeInteger(n) && n >= 1, 'Trials must be a positive whole number.')
    check(p >= 0 && p <= 1, 'Success probability must be between 0 and 1.')
    const width = Math.max(4, 4.5 * Math.sqrt(n * p * (1 - p)))
    return {
      discrete: true,
      domain: [
        Math.max(0, Math.floor(n * p - width)) - 0.5,
        Math.min(n, Math.ceil(n * p + width)) + 0.5,
      ],
      below: (k) => (k < 0 ? 0 : k >= n ? 1 : betaCDF(1 - p, n - k, k + 1)),
      above: (k) => (k <= 0 ? 1 : k > n ? 0 : betaCDF(p, k, n - k + 1)),
    }
  }
  check(lambda >= 0 && Number.isSafeInteger(Math.ceil(lambda)), 'Enter a nonnegative mean count.')
  const width = Math.max(4, 4.5 * Math.sqrt(lambda))
  return {
    discrete: true,
    domain: [Math.max(0, Math.floor(lambda - width)) - 0.5, Math.ceil(lambda + width) + 0.5],
    below: (k) => (k < 0 ? 0 : chiSquareSF(2 * lambda, 2 * (k + 1))),
    above: (k) => (k <= 0 ? 1 : chiSquareCDF(2 * lambda, 2 * k)),
  }
}

function quantile(model, p) {
  // In discrete distributions, choose the smallest integer with CDF >= p.
  const { discrete, below, above, domain } = model
  if (p === 0.5 && model.median != null) return model.median
  let [lo, hi] = domain
  const reaches = discrete
    ? (x) => (p <= 0.5 ? below(x) >= p * (1 - 1e-13) : above(x + 1) <= (1 - p) * (1 + 1e-13))
    : (x) => (p <= 0.5 ? below(x) >= p : above(x) <= 1 - p)
  if (discrete) {
    lo = -1
    hi = Math.ceil(hi)
  }
  let span = hi - lo
  while (!reaches(hi)) {
    hi += span
    span *= 2
    check(Number.isFinite(hi), 'This percentile exceeds the supported numeric range.')
  }
  while (reaches(lo)) {
    lo -= span
    span *= 2
    check(Number.isFinite(lo), 'This percentile exceeds the supported numeric range.')
  }
  // Very small fractional df can put lower quantiles close to zero.
  for (let i = 0; i < 1100; i++) {
    const mid = discrete ? Math.floor((lo + hi) / 2) : (lo + hi) / 2
    if (mid === lo || mid === hi) break
    if (reaches(mid)) hi = mid
    else lo = mid
  }
  check(
    discrete || Math.abs(below(hi) - p) < 1e-7,
    'This percentile exceeds the supported numeric range.',
  )
  return hi
}

// Subtract small right tails in the upper half to preserve precision.
function between(model, lower, upper) {
  const after = model.discrete ? 1 : 0
  const right = model.above(lower)
  if (right < 0.5) return right - model.above(upper + after)
  return model.below(upper) - model.below(lower - after)
}

export function calculateProbability(model, { region, lower, upper, percentile }) {
  const { below, above, discrete, domain } = model
  check(
    domain.every(Number.isFinite) && domain[1] > domain[0],
    'Choose parameters within the supported numeric range.',
  )
  if (region === 'percentile') {
    const p = number(percentile, 'percentile') / 100
    check(p > 0 && p < 1, 'Percentile must be strictly between 0 and 100.')
    const cutoff = quantile(model, p)
    return { probability: below(cutoff), cutoff, markers: [cutoff], regions: [[-Infinity, cutoff]] }
  }
  const value = number(upper, 'the cutoff')
  const one = region === 'below' || region === 'above'
  const low = one ? value : number(lower, 'the lower bound')
  check(
    !discrete || (Number.isSafeInteger(low) && Number.isSafeInteger(value)),
    'Use whole numbers for a count.',
  )
  check(low <= value, 'The lower bound cannot exceed the upper bound.')
  if (region === 'below')
    return { probability: below(value), markers: [value], regions: [[-Infinity, value]] }
  if (region === 'above')
    return { probability: above(value), markers: [value], regions: [[value, Infinity]] }
  const outside = region === 'outside'
  const area = outside ? (low === value ? 1 : below(low) + above(value)) : between(model, low, value)
  return {
    probability: Math.min(1, Math.max(0, area)),
    markers: [low, value],
    regions: outside
      ? [
          [-Infinity, low],
          [value, Infinity],
        ]
      : [[low, value]],
  }
}

// Return relative heights for drawing. Combine adjacent bars only when
// displaying individual counts would make the bars narrower than a few pixels.
export function probabilityPlot(model) {
  const {
    domain: [lo, hi],
    discrete,
    logHeight,
  } = model
  const points = []
  const step = discrete ? Math.ceil((hi - lo) / 170) : (hi - lo) / 360
  if (discrete) {
    for (let i = 0; i < hi - lo; i += step) {
      const start = lo + 0.5 + i
      const end = Math.min(hi - 0.5, start + step - 1)
      points.push({
        start: start - 0.5,
        end: end + 0.5,
        height: Math.max(0, between(model, start, end)),
      })
    }
  } else {
    for (let i = 0; i <= 360; i++) {
      const x = lo + i * step
      const height = logHeight(x)
      // A density can diverge at the origin. Draw the first half-step in
      // that case, keeping finite values and true zero density unchanged.
      points.push({ x, height: height < Infinity ? height : logHeight(x + step / 2) })
    }
  }
  const maximum = Math.max(...points.map((point) => point.height))
  check(
    Number.isFinite(maximum) && (!discrete || maximum > 0),
    'Try a smaller scale for this distribution.',
  )
  for (const point of points) {
    point.height = discrete ? point.height / maximum : Math.exp(point.height - maximum)
  }
  return { points, step }
}
