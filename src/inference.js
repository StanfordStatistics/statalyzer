import { moments, sum } from './sample.js'
import {
  betaCDF,
  betaQuantile,
  chiSquareSF,
  criticalValue,
  fSF,
  tailProbability,
} from './distributions.js'

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function numeric(values, n) {
  check(
    Array.isArray(values) && values.length === n && values.every(Number.isFinite),
    'Use numeric columns with complete, aligned observations.',
  )
  return values
}

function categories(values, n) {
  check(
    Array.isArray(values) &&
      values.length === n &&
      values.every((value) => value != null && String(value).trim() !== ''),
    'Choose a category for every observation in the analysis.',
  )
  return values.map(String)
}

// Order is meaningful: grouped estimates compare the first level to the second.
function levels(values, order, count, allowAbsent = false) {
  const seen = new Set(values)
  const groups = order?.map(String) ?? [...seen]
  const selected = new Set(groups)
  check(
    selected.size === groups.length &&
      (allowAbsent || groups.length === seen.size) &&
      [...seen].every((group) => selected.has(group)),
    'Choose each observed category exactly once.',
  )
  if (count) check(groups.length === count, 'Choose a grouping column with exactly two categories.')
  else check(groups.length >= 2, 'Choose a column with at least two categories.')
  return groups
}

function split({ y, x, groups }, count = 2) {
  const keys = categories(x, y.length)
  const names = levels(keys, groups, count)
  const byName = new Map(names.map((name) => [name, []]))
  y.forEach((value, i) => byName.get(keys[i]).push(value))
  return { groups: names, samples: [...byName.values()] }
}

function summary(values) {
  const stats = moments(values)
  check(Number.isFinite(stats.ss), 'Rescale large measurements before calculating statistics.')
  return stats
}

function welch(a, b) {
  const v1 = a.sd ** 2 / a.n,
    v2 = b.sd ** 2 / b.n
  const df = 1 / ((v1 / (v1 + v2)) ** 2 / (a.n - 1) + (v2 / (v1 + v2)) ** 2 / (b.n - 1))
  return { se: Math.sqrt(v1 + v2), df }
}

function wilson({ n, k, proportion: p }, z) {
  const adjustment = z ** 2 / n
  const center = (p + adjustment / 2) / (1 + adjustment)
  const margin = (z * Math.sqrt((p * (1 - p) + adjustment / 4) / n)) / (1 + adjustment)
  return [k === 0 ? 0 : center - margin, k === n ? 1 : center + margin]
}

function proportionDifference(counts, z, shared = false) {
  const [a, b] = counts
  const estimate = a.proportion - b.proportion
  // Mutually exclusive categories of one sample have negative covariance.
  // Otherwise the two denominators are disjoint groups of observations.
  const variance = shared
    ? (a.proportion + b.proportion - estimate ** 2) / a.n
    : sum(counts, (g) => (g.proportion * (1 - g.proportion)) / g.n)
  const margin = z * Math.sqrt(variance)
  return [Math.max(-1, estimate - margin), Math.min(1, estimate + margin)]
}

function binomialBounds(k, n, tail) {
  return [
    k === 0 ? 0 : betaQuantile(tail, k, n - k + 1),
    k === n ? 1 : betaQuantile(1 - tail, k + 1, n - k),
  ]
}

function checkConfidence(confidence) {
  check(
    Number.isFinite(confidence) && confidence > 0 && confidence < 1,
    'Enter a confidence level between 0 and 1.',
  )
}

// Worksheet intervals use just the selected samples. They have no null
// value, alternative hypothesis, test statistic or simulation settings.
export function meanInterval(samples, confidence) {
  checkConfidence(confidence)
  const [a, b] = samples.map(summary)
  const estimate = a.mean - (b?.mean ?? 0)
  if (a.n < 2 || (b && b.n < 2))
    return { estimate, status: b ? 'Need two observations in each group.' : 'Need two observations.' }
  const { se, df } = b ? welch(a, b) : { se: a.sd / Math.sqrt(a.n), df: a.n - 1 }
  if (!se) return { estimate, status: 'No variation to estimate a standard error.' }
  const margin = criticalValue((1 - confidence) / 2, df) * se
  return { estimate, ci: [estimate - margin, estimate + margin] }
}

// Each observation is a zero or one. Keep proportions on the probability
// scale until the worksheet converts them to percentages or percentage points.
export function proportionInterval(samples, confidence, shared = false) {
  checkConfidence(confidence)
  const counts = samples.map((values) => {
    const k = sum(values)
    return { n: values.length, k, proportion: k / values.length }
  })
  const [a, b] = counts
  const z = criticalValue((1 - confidence) / 2)
  if (!b) return { estimate: a.proportion, ci: wilson(a, z) }
  const estimate = a.proportion - b.proportion
  if (counts.some(({ n, k }) => k === 0 || k === n)) {
    // At 0% or 100% a plug-in standard error ignores an entire sample.
    // Bound both proportions simultaneously, allowing for dependence.
    const [left, right] = counts.map(({ k, n }) => binomialBounds(k, n, (1 - confidence) / 4))
    return {
      estimate,
      ci: [left[0] - right[1], left[1] - right[0]],
      method: 'Bonferroni · exact binomial',
    }
  }
  const ci = proportionDifference(counts, z, shared)
  const small = counts.some((g) => Math.min(g.k, g.n - g.k) < 10)
  return { estimate, ci, status: small ? 'Small counts make this approximation unreliable.' : null }
}

function meansTable(groups, samples) {
  return {
    title: 'Sample summaries',
    headers: ['Sample', 'n', 'Mean', 'Std. dev.'],
    rows: samples.map(({ n, mean, sd }, i) => [groups[i], n, mean, sd ?? '—']),
  }
}

function interval(options, low, high, min = -Infinity, max = Infinity) {
  return [
    options.alternative === 'less' ? min : Math.max(min, low),
    options.alternative === 'greater' ? max : Math.min(max, high),
  ]
}

function locationTest(options, estimate, se, df) {
  check(Number.isFinite(se) && se > 0, 'There is no measurable variation to estimate a standard error.')
  const statistic = (estimate - options.nullValue) / se
  const margin = criticalValue(options.alpha, df) * se
  return {
    estimate,
    se,
    df,
    statistic,
    statisticName: df == null ? 'z' : 't',
    pValue: tailProbability(statistic, options.alternative, df),
    ci: interval(options, estimate - margin, estimate + margin),
  }
}

const independent =
  'Observations should be independent and representative of the population of interest.'
const normalMean = 'Check for severe skew or outliers, especially in small samples.'

function means(method, options) {
  const { y, x, sigma } = options
  if (method === 'twoT') {
    const { groups, samples } = split(options)
    const stats = samples.map(summary)
    const [a, b] = stats
    check(a.n >= 2 && b.n >= 2, 'Welch’s test needs at least two observations in each group.')
    const { se, df } = welch(a, b)
    return {
      ...locationTest(options, a.mean - b.mean, se, df),
      groups,
      tables: [meansTable(groups, stats)],
      assumptions: ['Groups must be independent. Each person or unit should appear once.', normalMean],
    }
  }

  const paired = method === 'pairedT'
  const known = method === 'oneZ'
  if (paired) numeric(x, y.length)
  if (known)
    check(Number.isFinite(sigma) && sigma > 0, 'Enter a positive, known population standard deviation.')
  else check(y.length >= 2, 'Choose at least two observations for a t test.')
  const stats = summary(paired ? y.map((value, i) => value - x[i]) : y)
  const se = (known ? sigma : stats.sd) / Math.sqrt(stats.n)
  return {
    ...locationTest(options, stats.mean, se, known ? undefined : stats.n - 1),
    tables: [meansTable([paired ? 'Differences' : 'All rows'], [stats])],
    assumptions: paired
      ? [
          'Each row should be a matched pair. Pairs should be independent.',
          'Check the differences for severe skew and outliers.',
        ]
      : [
          independent,
          normalMean,
          ...(known ? ['The population standard deviation must be known.'] : []),
        ],
  }
}

// Exact binomial, using probability ordering for a two-sided test. Accumulate
// log odds relative to the observed count to avoid underflow in the tails.
function binomialTest(k, n, options) {
  const { nullValue: p, alpha, alternative } = options
  const lower = (count) => (count < 0 ? 0 : count >= n ? 1 : betaCDF(1 - p, n - count, count + 1))
  const upper = (count) => (count > n ? 0 : count === 0 ? 1 : betaCDF(p, count, n - count + 1))
  let pValue
  if (alternative === 'less') pValue = lower(k)
  else if (alternative === 'greater') pValue = upper(k)
  else {
    const odds = Math.log(p) - Math.log1p(-p)
    const increasing = k < n * p
    pValue = increasing ? lower(k) : upper(k)
    let logRatio = 0
    for (let j = k; increasing ? j < n : j > 0; j += increasing ? 1 : -1) {
      logRatio += increasing
        ? Math.log(n - j) - Math.log(j + 1) + odds
        : Math.log(j) - Math.log(n - j + 1) - odds
      if (logRatio <= 1e-9) {
        pValue += increasing ? upper(j + 1) : lower(j - 1)
        break
      }
    }
  }
  return {
    statisticName: 'Successes',
    statistic: k,
    pValue: Math.min(1, pValue),
    ci: interval(options, ...binomialBounds(k, n, alpha), 0, 1),
  }
}

function proportions(method, options) {
  const { y, nullValue: p, alternative, alpha } = options
  const values = categories(y, y.length)
  const success = String(options.success ?? values[0])
  const two = method === 'twoProp'
  const exact = method === 'binomial'
  const { groups, samples } = two ? split({ ...options, y: values }) : { samples: [values] }
  const counts = samples.map((sample) => {
    const n = sample.length
    const k = sum(sample, (value) => Number(value === success))
    return { n, k, proportion: k / n }
  })
  const [a, b] = counts
  const estimate = a.proportion - (b?.proportion ?? 0)
  const answer = {
    groups,
    success,
    estimate,
    assumptions: [independent, 'Classify each outcome as a success or a failure.'],
    warnings: [],
    tables: [
      {
        title: 'Successes for “' + success + '”',
        headers: ['Group', 'n', 'Successes', 'Proportion'],
        rows: counts.map(({ n, k, proportion }, i) => [groups?.[i] ?? 'All rows', n, k, proportion]),
      },
    ],
  }
  if (two) check(p === 0, 'The two-proportion test compares the groups under a difference of zero.')
  else check(p > 0 && p < 1, 'Enter a null proportion strictly between 0 and 1.')
  if (exact) return { ...answer, ...binomialTest(a.k, a.n, options) }

  const pooled = two ? (a.k + b.k) / y.length : p
  const se = Math.sqrt(pooled * (1 - pooled) * sum(counts, (group) => 1 / group.n))
  check(se > 0, 'A two-proportion z test needs both successes and failures.')
  const statistic = (estimate - p) / se
  const z = criticalValue(alpha)
  let ci
  if (two) {
    // Pooled SE under H0 for testing, unpooled SE for the Wald interval.
    ci = interval(options, ...proportionDifference(counts, z), -1, 1)
    answer.assumptions.push(
      'Use independent groups. The test pools their proportions. The interval uses separate estimates.',
    )
  } else {
    ci = interval(options, ...wilson(a, z), 0, 1)
    answer.assumptions.push('The interval uses the Wilson score method.')
  }
  if (
    counts.some((g) => g.n * Math.min(pooled, 1 - pooled) < 10 || (two && Math.min(g.k, g.n - g.k) < 10))
  ) {
    answer.warnings.push(
      two
        ? 'Some success or failure counts are small. The z test and interval may be unreliable.'
        : 'An expected count is below 10. Consider the exact binomial test.',
    )
  }
  return {
    ...answer,
    se,
    statistic,
    statisticName: 'z',
    pValue: tailProbability(statistic, alternative),
    ci,
  }
}

function chiSquare(method, options) {
  const { y, x } = options
  const outcomes = categories(y, y.length)
  const goodness = method === 'gof'
  // The proposed distribution can include categories with observed count zero.
  const labels = levels(outcomes, goodness ? options.groups : undefined, null, goodness)
  const outcomeIndex = new Map(labels.map((value, i) => [value, i]))
  let observed, expected, tables, df, groups
  if (goodness) {
    groups = labels
    const probabilities = options.probabilities ?? labels.map(() => 1 / labels.length)
    check(
      probabilities.length === labels.length &&
        probabilities.every((p) => p > 0 && p <= 1) &&
        Math.abs(sum(probabilities) - 1) < 1e-8,
      'Enter a positive probability for each category. They should sum to 1.',
    )
    observed = labels.map(() => 0)
    outcomes.forEach((value) => observed[outcomeIndex.get(value)]++)
    expected = probabilities.map((p) => p * y.length)
    df = labels.length - 1
    tables = [
      {
        title: 'Counts by category',
        headers: ['Category', 'Observed', 'Expected', 'Contribution to χ²'],
        rows: labels.map((name, i) => [
          name,
          observed[i],
          expected[i],
          (observed[i] - expected[i]) ** 2 / expected[i],
        ]),
      },
    ]
  } else {
    const keys = categories(x, y.length)
    groups = levels(keys, options.groups)
    check(groups.length * labels.length <= 10000, 'Choose columns with fewer distinct categories.')
    const index = new Map(groups.map((key, i) => [key, i]))
    observed = groups.map(() => labels.map(() => 0))
    outcomes.forEach((value, i) => observed[index.get(keys[i])][outcomeIndex.get(value)]++)
    const columns = labels.map((_, j) => sum(observed, (row) => row[j]))
    expected = observed.map((row) => {
      const total = sum(row)
      return columns.map((column) => (total * column) / y.length)
    })
    df = (groups.length - 1) * (labels.length - 1)
    tables = [observed, expected].map((table, i) => ({
      title: i ? 'Expected counts' : 'Observed counts',
      headers: ['Group', ...labels],
      rows: table.map((row, j) => [groups[j], ...row]),
    }))
  }
  const counts = observed.flat(),
    expectedCounts = expected.flat()
  const statistic = sum(counts, (count, i) => (count - expectedCounts[i]) ** 2 / expectedCounts[i])
  return {
    groups,
    labels,
    observed,
    expected,
    statistic,
    statisticName: 'χ²',
    df,
    pValue: chiSquareSF(statistic, df),
    tables,
    assumptions: [independent, 'Each observation should contribute to a single cell.'],
    warnings: expectedCounts.some((count) => count < 5)
      ? ['At least one expected count is below 5. The chi-square approximation may be unreliable.']
      : [],
  }
}

function anova(options) {
  const { groups, samples } = split(options, null)
  const stats = samples.map(summary)
  const { mean, n } = summary(options.y)
  const between = sum(stats, (g) => g.n * (g.mean - mean) ** 2)
  const within = sum(stats, (g) => g.ss)
  const df1 = groups.length - 1,
    df2 = n - groups.length
  check(df2 > 0 && within > 0, 'ANOVA needs some variation within at least one group.')
  const statistic = between / df1 / (within / df2)
  return {
    groups,
    statistic,
    statisticName: 'F',
    df: [df1, df2],
    pValue: fSF(statistic, df1, df2),
    assumptions: [
      independent,
      'Within each group, check for roughly normal values and similar variability across groups.',
    ],
    warnings: stats.some((g) => g.n < 2) ? ['At least one group has a single observation.'] : [],
    tables: [
      meansTable(groups, stats),
      {
        title: 'Analysis of variance',
        headers: ['Source', 'df', 'Sum of squares', 'Mean square'],
        rows: [
          ['Between groups', df1, between, between / df1],
          ['Within groups', df2, within, within / df2],
          ['Total', n - 1, between + within, '—'],
        ],
      },
    ],
  }
}

const dot = (a, b) => sum(a, (v, i) => v * b[i])
const squareNorm = (a) => dot(a, a)

function correlation(options) {
  const { y, x } = options
  const n = y.length,
    df = n - 2
  numeric(x, n)
  check(n >= 3, 'Pearson correlation requires at least three observations.')
  check(options.nullValue === 0, 'The Pearson test evaluates a population correlation of zero.')
  const a = summary(x),
    b = summary(y)
  check(a.ss > 0 && b.ss > 0, 'Both columns must vary to calculate a correlation.')
  const cross = sum(x, (value, i) => a.center(value) * b.center(y[i]))
  const raw = cross / Math.sqrt(a.ss) / Math.sqrt(b.ss)
  const r = Math.abs(raw) > 1 - 1e-15 ? Math.sign(raw) : raw
  const statistic = r * Math.sqrt(df / (1 - r ** 2))
  const margin = criticalValue(options.alpha) / Math.sqrt(n - 3)
  const center = Math.atanh(r)
  return {
    r,
    estimate: r,
    statistic,
    statisticName: 't',
    df,
    pValue: tailProbability(statistic, options.alternative, df),
    ci:
      n > 3
        ? interval(options, Math.tanh(center - margin), Math.tanh(center + margin), -1, 1)
        : undefined,
    assumptions: [
      independent,
      'Check for a linear relationship, approximately bivariate normal data and influential points.',
    ],
    warnings: n === 3 ? ['The Fisher interval requires at least four observations.'] : [],
  }
}

// QR decomposition of centered columns by modified Gram–Schmidt with a
// second orthogonalization pass. This avoids forming XᵀX and inverting it.
function orthogonalize(columns) {
  const r = columns.map(() => columns.map(() => 0))
  const q = []
  columns.forEach((column, j) => {
    const v = column.slice()
    for (let pass = 0; pass < 2; pass++) {
      q.forEach((basis, i) => {
        const projection = dot(v, basis)
        r[i][j] += projection
        for (let k = 0; k < v.length; k++) v[k] -= projection * basis[k]
      })
    }
    r[j][j] = Math.sqrt(squareNorm(v))
    check(
      r[j][j] > 1e-10 * Math.sqrt(squareNorm(column)),
      'Each predictor must vary independently of the others. Remove constant or redundant columns.',
    )
    q.push(v.map((value) => value / r[j][j]))
  })
  const inverse = r.map((row) => row.map(() => 0))
  for (let i = r.length - 1; i >= 0; i--) {
    inverse[i][i] = 1 / r[i][i]
    for (let j = i + 1; j < r.length; j++) {
      inverse[i][j] = -sum(r[i], (v, k) => (k > i ? v * inverse[k][j] : 0)) / r[i][i]
    }
  }
  return { q, inverse }
}

function regression(options) {
  const { x, y, predictors = [x], predictorNames = [], alternative, nullValue } = options
  const { n, mean, ss, center } = summary(y)
  const df = n - predictors.length - 1
  check(
    predictors.length && df > 0,
    'Use at least one predictor and at least two more rows than predictors.',
  )
  check(ss > 0, 'The response column must vary for regression.')
  const stats = predictors.map((values) => summary(numeric(values, n)))
  const centers = stats.map((column) => column.mean)
  const columns = predictors.map((values, j) => values.map(stats[j].center))
  const { q, inverse } = orthogonalize(columns)
  const centered = y.map(center)
  const projected = q.map((column) => dot(centered, column))
  const slopes = inverse.map((row) => dot(row, projected))
  const intercept = mean - dot(slopes, centers)
  const coefficients = [intercept, ...slopes]
  const residuals = centered.map((value, i) => value - sum(columns, (col, j) => slopes[j] * col[i]))
  const fitted = residuals.map((error, i) => y[i] - error)
  const sse = squareNorm(residuals)
  const exact = sse <= ss * 1e-28
  const rSquared = Math.max(0, 1 - sse / ss)
  const residualSE = Math.sqrt(sse / df)
  const interceptTerm = centers.map((_, i) => sum(inverse, (row, j) => centers[j] * row[i]))
  const scales = [
    Math.sqrt(1 / n + squareNorm(interceptTerm)),
    ...inverse.map((row) => Math.sqrt(squareNorm(row))),
  ]
  const tests = coefficients.map((estimate, i) => {
    if (exact) return { estimate }
    // The selected null applies to the focal slope only.
    const reference = i === 1 ? nullValue : 0
    const se = residualSE * scales[i]
    const statistic = (estimate - reference) / se
    return { estimate, se, statistic, pValue: tailProbability(statistic, alternative, df) }
  })
  const slope = slopes[0]
  const margin = criticalValue(options.alpha, df) * tests[1].se
  const names = ['Intercept', ...slopes.map((_, i) => predictorNames[i] ?? 'x' + (i + 1))]
  // Keep the small triangular factor for live predictions. Squared row lengths
  // in Q give centered leverages.
  const inputs = predictors.map((values, j) => ({
    name: names[j + 1],
    mean: centers[j],
    min: values.reduce((a, b) => Math.min(a, b)),
    max: values.reduce((a, b) => Math.max(a, b)),
  }))
  let maxLeverage = 0
  if (inputs.length > 1) {
    for (let i = 0; i < n; i++) {
      maxLeverage = Math.max(maxLeverage, 1 / n + sum(q, (column) => column[i] ** 2))
    }
  }
  return {
    ...tests[1],
    intercept,
    slope,
    coefficients,
    fitted,
    residuals,
    rSquared,
    residualSE,
    df,
    prediction: { inputs, inverse, responseMean: mean, exact, maxLeverage },
    adjustedRSquared: 1 - ((1 - rSquared) * (n - 1)) / df,
    statisticName: 't',
    ci: exact ? undefined : interval(options, slope - margin, slope + margin),
    assumptions: [
      independent,
      'Check that residuals have no systematic pattern, roughly constant spread and approximately normal tails.',
    ],
    warnings: exact
      ? ['The model fits exactly. With no residual variation, slope inference is unavailable.']
      : [],
    tables: [
      {
        title: 'Regression coefficients',
        headers: ['Term', 'Estimate', 'Std. error', 't', 'p-value'],
        rows: tests.map((test, i) => [
          names[i],
          test.estimate,
          test.se ?? '—',
          test.statistic ?? '—',
          test.pValue ?? '—',
        ]),
      },
    ],
  }
}

/** Two-sided intervals for the conditional mean and an independent new response.
 * The alternative chosen for a coefficient test does not affect these intervals.
 */
export function predict(fit, values, confidence = fit.confidence) {
  const { inputs, inverse, responseMean, exact, maxLeverage } = fit.prediction
  check(
    Array.isArray(values) && values.length === inputs.length && values.every(Number.isFinite),
    'Enter a number for each predictor.',
  )
  check(
    Number.isFinite(confidence) && confidence > 0 && confidence < 1,
    'Enter a confidence level between 0 and 1.',
  )
  const centered = values.map((v, i) => v - inputs[i].mean)
  const estimate = responseMean + dot(centered, fit.coefficients.slice(1))
  const coordinates = centered.map((_, i) => sum(inverse, (row, j) => centered[j] * row[i]))
  const leverage = 1 / fit.n + squareNorm(coordinates)
  check(
    Number.isFinite(estimate) && Number.isFinite(leverage),
    'Use values closer to the observed range.',
  )
  const warnings = []
  const outside = inputs.filter(({ min, max }, i) => values[i] < min || values[i] > max)
  if (outside.length) {
    warnings.push(
      'This prediction extrapolates beyond the observed range for ' +
        outside.map((input) => input.name).join(', ') +
        '. The fitted trend may change there.',
    )
  } else if (inputs.length > 1 && leverage > maxLeverage * (1 + 1e-10)) {
    warnings.push(
      'This combination of values lies farther from the center of the data than any observed row. The prediction relies on extrapolation.',
    )
  }
  const result = { estimate, leverage, warnings, confidence }
  if (exact || fit.residualSE === 0) {
    warnings.push(
      'With no residual variation, the model cannot estimate uncertainty for a new observation.',
    )
    return result
  }
  const scale = criticalValue((1 - confidence) / 2, fit.df) * fit.residualSE
  function bounds(varianceFactor) {
    const margin = scale * Math.sqrt(varianceFactor)
    return [estimate - margin, estimate + margin]
  }
  return { ...result, ci: bounds(leverage), pi: bounds(1 + leverage) }
}

// Mulberry32 keeps a demonstration repeatable when students change settings.
function randomSource(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function resample(method, options) {
  const { y, x, alternative, reps = 2000, seed = 42, alpha } = options
  const permutation = method === 'permutation'
  check(
    Number.isInteger(reps) && reps >= 2 && reps <= 100000,
    'Choose between 2 and 100,000 repetitions.',
  )
  check(Number.isInteger(seed), 'Choose a whole number for the random seed.')
  const random = randomSource(seed)
  const { groups, samples } = permutation || x != null ? split(options) : { samples: [y] }
  const summaries = samples.map(summary)
  const [a, b] = summaries
  const estimate = a.mean - (b?.mean ?? 0)
  const result = {
    reps,
    seed,
    groups,
    estimate,
    simulated: [],
    warnings: [],
    tables: [meansTable(groups ?? ['All rows'], summaries)],
    assumptions: [independent],
  }
  const draws = permutation ? Math.min(a.n, b.n) : y.length
  check(
    draws * reps <= 50000000,
    'This simulation is too large for an interactive calculation. Reduce repetitions or filter the rows.',
  )
  if (reps < 1000) result.warnings.push('Use at least 1,000 repetitions for a more stable result.')
  if (permutation) {
    check(
      options.nullValue === 0,
      'The permutation test compares group means under a difference of zero.',
    )
    result.assumptions.push('Under the null hypothesis, group labels must be exchangeable.')
    // Shuffle only the smaller group, computing the other mean by subtraction.
    const center = summary(y).mean
    const pool = y.map((value) => value - center)
    const total = sum(pool)
    const direction = draws === a.n ? 1 : -1
    const tolerance = 1e-12 * Math.max(Math.abs(estimate), summary(pool).sd)
    let extreme = 0
    for (let i = 0; i < reps; i++) {
      let subtotal = 0
      for (let j = 0; j < draws; j++) {
        const k = j + Math.floor(random() * (pool.length - j))
        const value = pool[k]
        pool[k] = pool[j]
        pool[j] = value
        subtotal += value
      }
      const difference = direction * (subtotal / draws - (total - subtotal) / (pool.length - draws))
      result.simulated.push(difference)
      if (
        alternative === 'greater'
          ? difference >= estimate - tolerance
          : alternative === 'less'
            ? difference <= estimate + tolerance
            : Math.abs(difference) >= Math.abs(estimate) - tolerance
      )
        extreme++
    }
    return {
      ...result,
      statisticName: 'Difference',
      statistic: estimate,
      pValue: (extreme + 1) / (reps + 1),
      extreme,
    }
  }
  check(
    samples.every((sample) => sample.length >= 2),
    'Bootstrap intervals need at least two observations per sample.',
  )
  result.assumptions.push(
    'Resample observations with replacement within each sample. The interval uses bootstrap percentiles.',
  )
  function drawMean(sample) {
    let total = 0
    for (let j = 0; j < sample.length; j++) total += sample[Math.floor(random() * sample.length)]
    return total / sample.length
  }
  for (let i = 0; i < reps; i++) {
    result.simulated.push(drawMean(samples[0]) - (b ? drawMean(samples[1]) : 0))
  }
  const sorted = [...result.simulated].sort((a, b) => a - b)
  function quantile(p) {
    const index = p * (sorted.length - 1)
    const i = Math.floor(index)
    return sorted[i] + (index - i) * (sorted[Math.ceil(index)] - sorted[i])
  }
  const se = summary(sorted).sd
  if (!se)
    result.warnings.push(
      'All bootstrap estimates are identical. The sample contains too little variation.',
    )
  return { ...result, se, ci: interval(options, quantile(alpha), quantile(1 - alpha)) }
}

/**
 * Analyze complete, aligned rows. y is the response. x supplies the predictor,
 * grouping column or paired measurement. Regression also accepts predictors
 * as an array of columns. Grouped differences use groups[0] minus groups[1].
 * Confidence is a fraction, and one-sided intervals use the parameter bounds.
 */
export function infer(method, options = {}) {
  const { y, confidence = 0.95, alternative = 'two-sided' } = options
  const nullValue = options.nullValue ?? (method === 'oneProp' || method === 'binomial' ? 0.5 : 0)
  check(Array.isArray(y) && y.length > 0, 'Choose a response column containing observations.')
  checkConfidence(confidence)
  check(Number.isFinite(nullValue), 'Enter a numeric null value.')
  check(['two-sided', 'greater', 'less'].includes(alternative), 'Choose a valid alternative hypothesis.')
  const alpha = (1 - confidence) / (alternative === 'two-sided' ? 2 : 1)
  const settings = { ...options, nullValue, alternative, confidence, alpha }
  const result = {
    n: y.length,
    confidence,
    alternative,
    nullValue,
    tables: [],
    warnings: [],
    assumptions: [],
  }
  if (['oneProp', 'twoProp', 'binomial'].includes(method))
    return { ...result, ...proportions(method, settings) }
  if (['gof', 'chiSquare'].includes(method)) return { ...result, ...chiSquare(method, settings) }
  numeric(y, y.length)
  switch (method) {
    case 'oneT':
    case 'oneZ':
    case 'twoT':
    case 'pairedT':
      return { ...result, ...means(method, settings) }
    case 'anova':
      return { ...result, ...anova(settings) }
    case 'correlation':
      return { ...result, ...correlation(settings) }
    case 'regression':
      return { ...result, ...regression(settings) }
    case 'permutation':
    case 'bootstrap':
      return { ...result, ...resample(method, settings) }
    default:
      throw new Error('Choose a supported statistical method.')
  }
}
