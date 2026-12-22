import { eda, estimateName, fmt, pairMethods, propMethods } from './analysis.js'
import { toCSV } from './data.js'
import { checks, resultTitle, testing, testOnly } from './resultHelpers.js'
import { columnComparison, sampleLine } from './sample.js'
import { equation, selection, twoWayPercentages, selectedEvent } from './statistics.js'

const percent = (p) => (p == null ? null : 100 * p)

function scatter(a, { keys, labels }) {
  const { design } = a.c
  const paired = design === 'paired'
  const chosen = paired || design === 'independent'
  const difference = labels.get('difference')
  if (chosen)
    labels.set(
      'difference',
      difference + ' (' + a.yName + ' − ' + a.xName + ', ' + (paired ? 'paired' : 'independent') + ')',
    )
  const needsFit = keys.some((key) => ['line', 'slope', 'intercept'].includes(key))
  return {
    title: 'Sample statistics',
    headers: keys.map((key) => labels.get(key)),
    keys,
    fill(b, indices, add) {
      const fit = needsFit ? (b.fit ?? sampleLine(b)) : null
      const values = {
        correlation: b.r?.r,
        rSquared: b.r?.r == null ? null : b.r.r ** 2,
        meanX: b.r?.xStats.mean,
        meanY: b.r?.stats.mean,
        slope: fit?.slope,
        intercept: fit?.intercept,
        line: fit && equation(fit),
      }
      const issues = []
      if (keys.includes('difference')) {
        if (!chosen) issues.push('Choose a study design.')
        else {
          values.difference = columnComparison(b, indices, paired).difference
          if (values.difference == null) issues.push('Both samples need observations.')
        }
      }
      if ((keys.includes('correlation') || keys.includes('rSquared')) && values.correlation == null)
        issues.push('Correlation and R² need variation on both axes.')
      if (!fit && needsFit) issues.push('A regression line needs at least two distinct X values.')
      add(
        keys.map((key) => values[key]),
        issues.join(' '),
      )
    },
  }
}

function frequencyRows(a, outcomes, event) {
  const grouped = a.method === 'counts'
  const groups = grouped ? a.groups : [null]
  const samples = new Map(groups.map((name) => [name, { n: 0, counts: new Map() }]))
  for (const { x, y } of a.points) {
    const sample = samples.get(grouped ? x : null)
    sample.n++
    sample.counts.set(y, (sample.counts.get(y) ?? 0) + 1)
  }
  const rows = []
  for (const [name, { n, counts }] of samples) {
    const prefix = grouped ? [name] : []
    // Sparse mode retains the selected event, even for zero successes.
    const labels = outcomes ?? new Set([...counts.keys(), event])
    for (const label of labels) {
      const count = counts.get(label) ?? 0
      rows.push([label == null ? prefix : [...prefix, label], { proportion: percent(count / n) }])
    }
  }
  return rows
}

function descriptive(a, full, entries) {
  const pairs = a.method === 'scatter'
  const selected = selection(full && pairs ? { ...a, method: 'explore' } : a)
  // Older reports requested a single event from the low-level table API.
  // The worksheet now uses relationshipTables for all categorical pairs.
  if (a.method === 'counts') {
    selected.labels = new Map([['proportion', 'Proportion (%)']])
    selected.keys = (a.c.statistics ?? []).filter((key) => selected.labels.has(key))
  }
  selected.keys = selected.keys.filter((key) => !twoWayPercentages.has(key))
  if (!full && !selected.keys.length) return null
  if (!full && pairs) return scatter(a, selected)

  const { labels } = selected
  const keys = full ? [...labels.keys()].filter((key) => !twoWayPercentages.has(key)) : selected.keys
  const counts = a.method === 'counts'
  const grouped = a.method === 'grouped' || counts
  const category = !a.numeric
  const dimensions = []
  if (pairs) dimensions.push('Variable')
  if (grouped) dimensions.push(a.xName)
  if (category) dimensions.push(a.yName)

  // Pick the outcome and subtraction order once, even when a subgroup
  // contains none of the chosen outcome or only one of the two groups.
  const event = category && a.r ? selectedEvent(a) : null
  let outcomes = [event]
  if (category && (!counts || full)) {
    const levels = a.r?.freq?.map(([name]) => name) ?? a.outcomes
    const groups = entries.reduce((sum, e) => sum + (counts ? e.analysis.groups.length : 1), 0)
    // Never allocate a quadratic table of zeros for high-cardinality IDs.
    outcomes = levels.length * groups > Math.max(10000, 2 * a.points.length) ? null : levels
  }
  const [first, second] = a.c.summaryPair ?? (a.groups.length === 2 ? a.groups : [])
  const compare = !full && grouped && keys.includes(a.c.compare) && a.c.compare
  const difference = compare && first != null && second != null && first !== second
  const headers = [...dimensions, ...keys.map((k) => labels.get(k))]
  if (difference) {
    const metric = compare === 'proportion' ? 'Proportion' : labels.get(compare)
    const label = metric + ' difference (' + first + ' − ' + second + ')'
    headers.push(label + (compare === 'proportion' ? ' (pp)' : ''))
  }

  function samples(b) {
    if (!b.numeric) return frequencyRows(b, outcomes, event)
    if (pairs)
      return [
        [[b.xName], b.r.xStats],
        [[b.yName], b.r.stats],
      ]
    if (grouped) return b.r.byGroup.map(([group, stats]) => [[group], stats])
    return [[[], b.r.stats]]
  }
  return {
    title: full ? 'Descriptive statistics' : 'Sample statistics',
    headers,
    keys: [
      ...dimensions.map(() => null),
      ...keys,
      ...(difference && compare !== 'median' ? [compare + 'Difference'] : []),
    ],
    fill(b, indices, add) {
      const rows = samples(b)
      const left = difference && rows.find(([[name]]) => name === first)
      const right = difference && rows.find(([[name]]) => name === second)
      for (const row of rows) {
        const [prefix, stats] = row
        const values = keys.map((k) => stats[k])
        let status = values.includes(null) ? 'Spread needs at least two observations.' : ''
        if (difference && row === (left || rows[0])) {
          if (left && right) values.push(left[1][compare] - right[1][compare])
          else status = 'Both comparison groups need observations.'
        }
        add([...prefix, ...values], status)
      }
    },
  }
}

// The same columns apply to every subgroup, even if the first one has too
// few observations for an interval, a test, or the entire calculation.
function inference(a, entries) {
  const { method, c } = a
  const results = entries.map((entry) => entry.analysis).filter((b) => b.r)
  const example = results.find((b) => b.r.pValue != null) ?? results[0] ?? a
  const showTest = testing(a)
  const proportion = propMethods.includes(method)
  const unit = !proportion ? '' : method === 'twoProp' ? ' (pp)' : ' (%)'
  const scale = proportion ? percent : (value) => value
  const fields = []
  const field = (label, read) => fields.push([label, read])
  const pair = pairMethods.includes(method)
  const omnibus = ['anova', 'chiSquare', 'gof'].includes(method)
  const regression = method === 'regression'
  if (proportion) field(a.yName, (r) => r.success)
  if (!omnibus) {
    let label = estimateName(a)
    if (pair && example.r?.groups) label += ' (' + example.r.groups.join(' − ') + ')'
    if (method === 'pairedT') label += ' (' + a.yName + ' − ' + a.xName + ')'
    if (regression && c.extras.length) label += ' (' + a.xName + ')'
    field(label + unit, (r) => scale(r.estimate))
    if (!testOnly.includes(method)) {
      const level = fmt(c.confidence * 100) + '% CI'
      field(level + ' lower' + unit, (r) => scale(r.ci?.[0]))
      field(level + ' upper' + unit, (r) => scale(r.ci?.[1]))
    }
  }
  if (showTest) {
    // Exact binomial and permutation statistics are the observed successes
    // and the mean difference, which have their own columns.
    if (example.r?.statisticName && method !== 'binomial' && method !== 'permutation')
      field(example.r.statisticName + ' statistic', (r) => r.statistic)
    field('P-value', (r) => r.pValue)
    if (!omnibus) {
      field('Null value' + unit, (r) => scale(r.nullValue))
      field('Alternative', (r) => r.alternative)
    }
  }
  if (regression) {
    field('Intercept', (r) => r.intercept)
    c.extras.forEach((index, i) => {
      field('Slope (' + a.data.columns[index].name + ')', (r) => r.coefficients[i + 2])
    })
    field('R²', (r) => r.rSquared)
    if (c.extras.length) field('Adjusted R²', (r) => r.adjustedRSquared)
    field('Residual SE', (r) => r.residualSE)
  }
  if (pair) {
    example.r?.groups?.forEach((name, i) => {
      field('n (' + name + ')', (r) => r.tables[0].rows[i][1])
      if (proportion) field('Successes (' + name + ')', (r) => r.tables[0].rows[i][2])
      field((proportion ? 'Proportion (%)' : 'Mean') + ' (' + name + ')', (r) =>
        scale(r.tables[0].rows[i][proportion ? 3 : 2]),
      )
    })
  } else if (proportion) field('Successes', (r) => r.tables[0].rows[0][2])
  if (results.some((b) => b.r.se != null) && (!proportion || showTest)) {
    const label = !proportion ? 'Standard error' : method === 'twoProp' ? 'Pooled null SE' : 'Null SE'
    field(label + unit, (r) => scale(r.se))
  }
  if (method === 'anova') {
    field('Between df', (r) => r.df[0])
    field('Within df', (r) => r.df[1])
  } else if (results.some((b) => b.r.df != null)) field('df', (r) => r.df)
  if (method.startsWith('bootstrap') || method === 'permutation') {
    field('Repetitions', (r) => r.reps)
    field('Seed', (r) => r.seed)
  }
  return {
    title: resultTitle(a),
    headers: ['n', ...fields.map(([label]) => label)],
    fill(b, indices, add) {
      if (!b.r) {
        const n =
          pair && c.pair ? b.points.filter(({ x }) => c.pair.includes(x)).length : b.points.length
        return add([n], b.error)
      }
      const row = [b.r.n, ...fields.map(([, read]) => read(b.r))]
      add(row, checks(b).warnings.join(' '))
    },
  }
}

// User columns may have the same name as a statistic or another role.
export function uniqueHeaders(headers) {
  const seen = new Set()
  return headers.map((header) => {
    let name = header
    for (let n = 2; seen.has(name); n++) name = header + ' (' + n + ')'
    seen.add(name)
    return name
  })
}

export function resultCSV({ headers, rows }) {
  return toCSV({ columns: headers.map((name) => ({ name })), rows }) + '\r\n'
}

// A table in the selected group's full report should identify that group
// even after the CSV has been separated from the report.
export function detailTable(a, table) {
  if (!a.group) return table
  const names = a.group.columns.map((i) => a.data.columns[i].name)
  return {
    ...table,
    headers: uniqueHeaders([...names, ...table.headers]),
    rows: table.rows.map((row) => [...a.group.values, ...row]),
  }
}

export function analysisTable(a, indices, { full = false } = {}) {
  const { columns, entries } = a.strata ?? {
    columns: a.group?.columns ?? [],
    entries: [{ values: a.group?.values ?? [], indices, analysis: a }],
  }
  const explore = eda.includes(a.method)
  const spec = explore ? descriptive(a, full, entries) : inference(a, entries)
  const rows = [],
    entryIndices = [],
    statuses = []
  if (!spec) return { title: 'Sample statistics', headers: [], keys: [], rows, entryIndices }
  const headers = [...columns.map((index) => a.data.columns[index].name), ...spec.headers]
  const keys = [...columns.map(() => null), ...spec.headers.map((_, i) => spec.keys?.[i] ?? null)]
  entries.forEach(({ values, analysis: b, indices }, index) => {
    function add(cells, status) {
      const row = spec.headers.map((_, i) => cells[i] ?? null)
      rows.push([...values, ...row])
      entryIndices.push(index)
      statuses.push(status || null)
    }
    if (explore && !b.r && !(b.method === 'scatter' && !full && b.c.design === 'independent'))
      add([], b.error)
    else spec.fill(b, indices, add)
  })
  if (statuses.some(Boolean)) {
    headers.push('Status')
    keys.push(null)
    rows.forEach((row, i) => row.push(statuses[i]))
  }
  return { title: spec.title, headers: uniqueHeaders(headers), keys, rows, entryIndices }
}
