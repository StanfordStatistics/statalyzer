import { moments, sampleLine } from './sample.js'
import { infer } from './inference.js'
import { missingLabel } from './facets.js'

const N = 'number',
  C = 'category'
export const methods = {
  explore: ['Distributions', 'What does one variable look like?', 'Explore', 'any'],
  scatter: ['Scatterplot', 'How do two measurements vary together?', 'Explore', N, N],
  grouped: ['Group summaries', 'How do distributions vary across groups?', 'Explore', N, C],
  counts: ['Contingency table', 'How often do categories occur together?', 'Explore', C, C],
  regression: [
    'Linear regression',
    'Can I predict a number from one or more measurements?',
    'Relationships',
    N,
    N,
  ],
  correlation: ['Pearson correlation', 'How strong is the linear relationship?', 'Relationships', N, N],
  oneT: ['One-sample t test', 'Estimate a mean and test a proposed value.', 'Means', N],
  twoT: ['Two-sample t test', 'Compare the means of two independent groups (Welch).', 'Means', N, C],
  pairedT: ['Paired t test', 'Compare two measurements on the same units.', 'Means', N, N],
  anova: ['One-way ANOVA', 'Do the means differ across two or more groups?', 'Means', N, C],
  oneZ: ['One-sample z test', 'Estimate a mean with a known population SD.', 'Means', N],
  oneProp: [
    'One-proportion z test',
    'Estimate a proportion and test a proposed value.',
    'Categories',
    C,
  ],
  twoProp: [
    'Two-proportion z test',
    'Compare the same outcome in two independent groups.',
    'Categories',
    C,
    C,
  ],
  binomial: ['Exact binomial test', 'Test one proportion, even with small counts.', 'Categories', C],
  chiSquare: [
    'Chi-square test of independence',
    'Are two categorical variables associated?',
    'Categories',
    C,
    C,
  ],
  gof: ['Chi-square goodness of fit', 'Do counts follow a proposed distribution?', 'Categories', C],
  bootstrap: ['Bootstrap interval', 'Estimate a mean with repeated samples.', 'Resampling', N],
  bootstrapDiff: ['Bootstrap difference', 'Estimate a gap between two group means.', 'Resampling', N, C],
  permutation: [
    'Permutation test',
    'How unusual is the gap after shuffling groups?',
    'Resampling',
    N,
    C,
  ],
}
export const pairMethods = ['twoT', 'twoProp', 'permutation', 'bootstrapDiff']
export const propMethods = ['oneProp', 'binomial', 'twoProp']
export const eda = ['explore', 'counts', 'grouped', 'scatter']
export const canSetNull = ['oneT', 'oneZ', 'oneProp', 'binomial', 'twoT', 'pairedT', 'regression']
export function fits(col, type) {
  return col && (type === 'any' || col.type === type)
}
export const uniq = (values) => [...new Set(values)]
export const levels = (data, index) =>
  uniq(
    data.rows
      .map((row) => row[index])
      .filter((v) => v != null)
      .map(String),
  )
export function setup(data, method, prev = {}) {
  const [, , , a, b] = methods[method]
  const columns = data.columns
  const find = (type, prefer, except = -1) => {
    if (!type) return -1
    const valid = fits(columns[prefer], type) && prefer !== except
    const needsTwo = except !== -1 && type === C && pairMethods.includes(method)
    if (valid && (!needsTwo || levels(data, prefer).length === 2)) return prefer
    const matches = columns.map((c, i) => (fits(c, type) && i !== except ? i : -1)).filter((i) => i >= 0)
    if (needsTwo) {
      const two = matches.find((i) => levels(data, i).length === 2)
      if (two != null) return two
    }
    return valid ? prefer : (matches[0] ?? -1)
  }
  let y = find(a, prev.y)
  if (method === 'twoProp' && y >= 0 && y !== prev.y && levels(data, y).length === 2) {
    // Reserve a lone binary column for grouping if there is another outcome.
    y = columns.findIndex((col, i) => col.type === C && i !== y)
    if (y === -1) y = find(a, prev.y)
  }
  const x = prev.keepRoles && fits(columns[prev.x], b) ? prev.x : find(b, prev.x, y)
  return {
    method,
    y,
    x,
    extras: [],
    color: prev.color ?? -1,
    size: prev.size ?? -1,
    shape: prev.shape ?? -1,
    confidence: prev.confidence ?? 0.95,
    alternative: 'two-sided',
    nullValue: ['oneProp', 'binomial'].includes(method) ? 0.5 : 0,
    sigma: '',
    line: method === 'regression',
    band: false,
    reps: 2000,
    seed: 42,
    plot: '',
    bins: 0,
    wide: false,
    reverse: false,
    pair: null,
  }
}
export function filterIndices(data, filters) {
  const indices = []
  data.rows.forEach((row, i) => {
    if (
      filters.every(({ index, op, value }) => {
        const v = row[index]
        if (op === 'missing') return v == null
        if (v == null) return false
        switch (op) {
          case 'eq':
            return String(v) === String(value)
          case 'ne':
            return String(v) !== String(value)
          case 'lt':
            return v < +value
          case 'gt':
            return v > +value
          case 'le':
            return v <= +value
          case 'ge':
            return v >= +value
          case 'present':
            return true
          case 'contains':
            return String(v).toLowerCase().includes(String(value).toLowerCase())
          default:
            return false
        }
      })
    )
      indices.push(i)
  })
  return indices
}
export function extent(values) {
  let lo = Infinity,
    hi = -Infinity
  for (const v of values) {
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  return [lo, hi]
}
// Linear interpolation between order statistics of an ascending array.
export function quantileOf(sorted, p) {
  const index = (sorted.length - 1) * p,
    first = Math.floor(index)
  return sorted[first] + (sorted[Math.ceil(index)] - sorted[first]) * (index - first)
}
export function summary(values) {
  const sorted = values.slice().sort((a, b) => a - b)
  const n = values.length
  const quantile = (p) => quantileOf(sorted, p)
  const { mean, sd } = moments(values)
  const q1 = quantile(0.25),
    q3 = quantile(0.75)
  return { n, mean, sd, min: sorted[0], q1, median: quantile(0.5), q3, max: sorted[n - 1], iqr: q3 - q1 }
}
export function frequencies(values) {
  const freq = new Map()
  for (const v of values) freq.set(v, (freq.get(v) ?? 0) + 1)
  return [...freq.entries()].sort((a, b) => b[1] - a[1])
}
export function buckets(values, count, domain = extent(values)) {
  const [min, max] = domain
  const width = (max - min) / count || 1
  const bins = Array.from({ length: min === max ? 1 : count }, (_, i) => ({
    lo: min + i * width,
    hi: min + (i + 1) * width,
    n: 0,
  }))
  for (const v of values) bins[Math.max(0, Math.min(bins.length - 1, Math.floor((v - min) / width)))].n++
  return bins
}
function describe(a) {
  const { x, y, groups, method, numeric } = a
  if (!numeric) {
    const freq = frequencies(y)
    if (method === 'counts') {
      if (groups.length * freq.length > 10000) return { freq, tables: [] }
      const labels = freq.map((r) => r[0])
      const counts = new Map(groups.map((g) => [g, new Map()]))
      y.forEach((v, i) => {
        const row = counts.get(x[i])
        row.set(v, (row.get(v) ?? 0) + 1)
      })
      const rows = groups.map((g) => [g, ...labels.map((k) => counts.get(g).get(k) ?? 0)])
      return {
        tables: [
          { title: 'Counts', headers: ['Group', ...labels], rows },
          {
            title: 'Row percentages',
            headers: ['Group', ...labels],
            rows: rows.map(([g, ...ns]) => {
              const total = ns.reduce((a, b) => a + b, 0)
              return [g, ...ns.map((n) => fmt((100 * n) / total, 1) + '%')]
            }),
          },
        ],
        freq,
      }
    }
    return {
      freq,
      tables: [
        {
          title: 'Frequencies',
          headers: ['Category', 'Count', 'Percent'],
          rows: freq.map(([v, n]) => [v, n, fmt((n / y.length) * 100, 2) + '%']),
        },
      ],
    }
  }
  const stats = summary(y)
  if (method === 'scatter') {
    const xStats = summary(x)
    const r =
      xStats.sd && stats.sd
        ? Math.max(
            -1,
            Math.min(
              1,
              x.reduce(
                (sum, v, i) => sum + ((v - xStats.mean) / xStats.sd) * ((y[i] - stats.mean) / stats.sd),
                0,
              ) /
                (y.length - 1),
            ),
          )
        : null
    return {
      stats,
      xStats,
      r,
      tables: [
        {
          title: 'Descriptive statistics for complete pairs',
          headers: ['Variable', 'Mean', 'SD', 'Min', 'Q1', 'Median', 'Q3', 'Max'],
          rows: [
            [a.xName, xStats],
            [a.yName, stats],
          ].map(([name, s]) => [name, s.mean, s.sd, s.min, s.q1, s.median, s.q3, s.max]),
        },
      ],
    }
  }
  const subsets = new Map(groups.map((g) => [g, []]))
  if (x) y.forEach((v, i) => subsets.get(x[i]).push(v))
  const byGroup = [...subsets].map(([g, v]) => [g, summary(v)])
  return {
    stats,
    byGroup,
    tables: [
      {
        title: 'Descriptive statistics',
        headers: [
          'Group',
          'n',
          'Mean',
          'SD',
          'Min',
          'Q1',
          'Median',
          'Q3',
          'Max',
          'IQR',
          'Variance',
          'Std. error',
        ],
        rows: [...byGroup, ['Overall', stats]].map(([g, s]) => [
          g,
          ...Object.values(s),
          s.sd == null ? null : s.sd ** 2,
          s.sd == null ? null : s.sd / Math.sqrt(s.n),
        ]),
      },
    ],
  }
}

export function analyze(data, c, indices, scope = {}) {
  const { method } = c
  const [, , , typeY, typeX] = methods[method]
  const col = (i) => data.columns[i]
  const a = {
    method,
    data,
    c,
    indices,
    total: indices.length,
    numeric: col(c.y)?.type === N,
    yName: col(c.y)?.name,
    xName: col(c.x)?.name,
    groups: [],
    outcomes: [],
    points: [],
  }
  try {
    if (!fits(col(c.y), typeY) || (typeX && !fits(col(c.x), c.wide ? N : typeX))) {
      throw Error('Drag a column header to an axis. Click the type icon to change its type.')
    }
    if (!indices.length) throw Error('No rows to analyze. Try adjusting a filter or putting a row back.')
    const predictors = [c.x, ...c.extras]
    if (typeX && new Set([c.y, ...predictors]).size !== predictors.length + 1)
      throw Error('Use a different variable for each role.')
    if (c.wide) {
      for (const i of indices) {
        for (const j of [c.y, c.x]) {
          const y = data.rows[i][j]
          if (y != null) a.points.push({ i, y, x: col(j).name })
        }
      }
      a.total = indices.length * 2
      a.yName = 'Value'
      a.xName = 'Sample'
    } else {
      for (const i of indices) {
        const row = data.rows[i]
        if (row[c.y] == null || (typeX && predictors.some((j) => row[j] == null))) continue
        a.points.push({ i, y: row[c.y], x: row[c.x], color: row[c.color] })
      }
    }
    a.missing = a.total - a.points.length
    a.omitted = 0
    if (typeX === C) {
      const present = new Set(a.points.map((p) => p.x))
      if (scope.groupOrder) {
        a.groups = [...present].sort((l, r) => scope.groupOrder.get(l) - scope.groupOrder.get(r))
      } else {
        const order = c.wide ? [col(c.y).name, col(c.x).name] : levels(data, c.x)
        a.groups = order.filter((g) => present.has(g))
      }
      if (pairMethods.includes(method)) {
        a.choices = a.groups
        if (!c.wide && c.pair) {
          if (!c.pair.every((g) => present.has(g)) || c.pair[0] === c.pair[1]) {
            throw Error('Choose two different groups with complete observations.')
          }
          const before = a.points.length
          a.points = a.points.filter((p) => c.pair.includes(p.x))
          a.omitted = before - a.points.length
          a.groups = c.pair
        }
      }
    }
    const y = (a.y = a.points.map((p) => p.y))
    const x = (a.x = typeX ? a.points.map((p) => p.x) : undefined)
    if (!a.numeric) a.outcomes = uniq(y)
    if (!y.length) throw Error('No complete observations. Try another variable or filter.')
    const opts = { ...c, x, y }
    if (propMethods.includes(method)) {
      opts.success = a.success = c.success ?? levels(data, c.y)[0]
    }
    if (pairMethods.includes(method)) {
      if (a.groups.length !== 2)
        throw Error(
          a.groups.length > 2
            ? 'Select two groups above to define the difference.'
            : 'Choose a variable with two groups, or check your filters.',
        )
      opts.groups = c.reverse ? [...a.groups].reverse() : a.groups
    }
    // With categorical mappings the combined rows supply the plot and controls
    // only. Do not run or expose an additional inference on pooled observations.
    if (scope.frame && !eda.includes(method)) {
      a.r = { n: y.length, groups: opts.groups, success: a.success }
      return a
    }
    if (method === 'gof' && scope.outcomes) opts.groups = scope.outcomes
    if (method === 'regression') {
      opts.predictors = predictors.map((j) => a.points.map((p) => data.rows[p.i][j]))
      opts.predictorNames = predictors.map((j) => col(j).name)
    }
    if (method === 'gof' && c.probText)
      opts.probabilities = c.probText
        .trim()
        .split(/[,\s]+/)
        .map(Number)
    if (eda.includes(method)) {
      // The workspace builds its own frequency tables. Avoid constructing a
      // dense cross-tabulation for the entire sample or each stratum.
      const description =
        !a.numeric && (scope.frame || scope.groupOrder) ? { freq: frequencies(y) } : describe(a)
      a.r = { n: y.length, warnings: [], assumptions: [], ...description }
    } else {
      a.r = infer(method === 'bootstrapDiff' ? 'bootstrap' : method, opts)
    }
    if (!scope.frame && method === 'scatter' && c.line) {
      const fit = sampleLine(a)
      if (fit) a.fit = fit
    }
    if (method === 'correlation' && c.line)
      a.fit = infer('regression', { x, y, confidence: c.confidence })
    if (method === 'regression') a.fit = a.r
  } catch (e) {
    a.error = e.message
  }
  return a
}
// Group source rows, not rendered marks. This preserves paired data, unmatched
// cells, categories sharing a legend symbol, and observations on other pages.
export function groupingColumns(data, c) {
  return uniq([c.facets?.row, c.facets?.col, c.color, c.shape]).filter(
    (i) => data.columns[i]?.type === C,
  )
}
export function analyzeWorkspace(data, c, indices) {
  const columns = groupingColumns(data, c)
  if (!columns.length) return analyze(data, c, indices)
  const a = analyze(data, c, indices, { frame: true })
  if (a.error && !eda.includes(c.method)) return a

  const missing = columns.map((j) => missingLabel(new Set(indices.map((i) => data.rows[i][j]))))
  const entries = []
  const byRow = new Map()
  const positions = new Map()
  for (const i of indices) {
    const values = columns.map((j, k) => String(data.rows[i][j] ?? missing[k]))
    const key = JSON.stringify(values)
    if (!positions.has(key)) {
      positions.set(key, entries.length)
      entries.push({ values, indices: [] })
    }
    const index = positions.get(key)
    entries[index].indices.push(i)
    byRow.set(i, index)
  }

  // The event, comparison order and proposed distribution must mean the same
  // thing in every group, including those in which a level is absent.
  const config = {
    ...c,
    success: a.success ?? c.success,
    event: a.r?.freq?.some(([name]) => name === c.event) ? c.event : a.r?.freq?.[0]?.[0],
    summaryPair: c.summaryPair ?? (a.groups.length === 2 ? a.groups : null),
    pair: !c.wide && pairMethods.includes(c.method) ? a.groups : c.pair,
  }
  const scope = {
    groupOrder: new Map((a.choices ?? a.groups).map((name, i) => [name, i])),
    outcomes: a.outcomes,
  }
  for (const entry of entries) {
    entry.analysis = analyze(data, config, entry.indices, scope)
    entry.analysis.group = { columns, values: entry.values }
  }
  a.strata = { columns, entries, byRow }
  return a
}

// Fitted values belong to the model for the observation's own group. Keep
// original point order for selection and facet indexing, omitting failed fits.
export function regressionDiagnostics(a) {
  if (!a.strata) return a
  const fitted = [],
    residuals = [],
    points = []
  const offsets = new Map()
  for (const point of a.points) {
    const group = a.strata.byRow.get(point.i)
    const { r } = a.strata.entries[group].analysis
    if (!r) continue
    const i = offsets.get(group) ?? 0
    offsets.set(group, i + 1)
    points.push(point)
    fitted.push(r.fitted[i])
    residuals.push(r.residuals[i])
  }
  return {
    ...a,
    points,
    x: points.map((p) => p.x),
    y: points.map((p) => p.y),
    r: { ...a.r, n: points.length, fitted, residuals },
  }
}

export function fmt(v, digits = 2) {
  if (v == null || Number.isNaN(v)) return '—'
  if (typeof v !== 'number') return v
  if (!isFinite(v)) return v < 0 ? '−∞' : '∞'
  if (v !== 0 && (Math.abs(v) < 10 ** -digits || Math.abs(v) >= 1e8)) return v.toExponential(2)
  return v.toLocaleString('en-US', { maximumFractionDigits: digits }).replace(/^-/, '−')
}
export const prob = (p) => (p < 0.001 ? '< 0.001' : fmt(p, 3))
export const short = (name) => name?.replace(/\s+\([^()]+\)$/, '') || name
export const unit = (name) => name?.match(/\s+\(([^()]+)\)$/)?.[1]
export function estimateName(a) {
  return (
    {
      regression: 'Slope',
      correlation: 'Correlation (r)',
      twoT: 'Mean difference',
      pairedT: 'Mean difference',
      oneProp: 'Proportion',
      twoProp: 'Proportion difference',
      binomial: 'Proportion',
      bootstrapDiff: 'Mean difference',
      permutation: 'Mean difference',
    }[a.method] ?? 'Mean'
  )
}
