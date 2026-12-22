import { fmt, short, unit } from './analysis.js'
import { columnComparison, sampleLine } from './sample.js'

// Pairs of stable keys and display labels. Store only the keys in the
// worksheet so edits and filters always recompute the selected values.
export const numericMeasures = [
  ['mean', 'Mean'],
  ['sd', 'Std. deviation'],
  ['min', 'Minimum'],
  ['q1', 'First quartile'],
  ['median', 'Median'],
  ['q3', 'Third quartile'],
  ['max', 'Maximum'],
]

// One choice updates several table columns together. Keeping the underlying
// keys lets a heading, comparison or saved worksheet still refer to one value.
export const quantitativeOptions = [
  ['meanSd', 'Mean and standard deviation'],
  ['fiveNumber', 'Five-number summary'],
]
export const categoricalOptions = [['proportion', 'Proportion (%)']]
export const twoWayPercentages = new Set(['percentX', 'percentY', 'percentTotal'])

export function percentageOptions(a) {
  return [
    ['percentX', 'Within ' + a.xName],
    ['percentY', 'Within ' + a.yName],
    ['percentTotal', 'All pairs'],
  ]
}

const summaries = {
  meanSd: ['mean', 'sd'],
  fiveNumber: ['min', 'q1', 'median', 'q3', 'max'],
}

export function checked(keys, id) {
  if (id === 'twoWay') return keys.some((key) => twoWayPercentages.has(key))
  return summaries[id]?.every((key) => keys.includes(key)) ?? keys.includes(id)
}

export function toggleMeasures({ keys, active }, id) {
  if (!id) return { keys: [], active: undefined }
  const measures = summaries[id] ?? [id]
  const others = keys.filter((key) => !measures.includes(key))
  if (checked(keys, id))
    return { keys: others, active: others.includes(active) ? active : others.at(-1) }
  return { keys: [...others, ...measures], active: id === 'fiveNumber' ? 'median' : measures[0] }
}

export function summaryLayers(keys) {
  const meanSd = checked(keys, 'meanSd')
  const fiveNumber = checked(keys, 'fiveNumber')
  return meanSd || fiveNumber ? { meanSd, fiveNumber } : null
}

function choices(a) {
  if (a.method === 'scatter') {
    const comparable = !(
      a.data.sample &&
      unit(a.xName) &&
      unit(a.yName) &&
      unit(a.xName) !== unit(a.yName)
    )
    const sections = [
      [
        'Relationship',
        [
          ['correlation', 'Correlation (r)'],
          ['rSquared', 'R²'],
        ],
      ],
      [
        'Least squares',
        [
          ['line', 'Regression line'],
          ['slope', 'Slope'],
          ['intercept', 'Intercept'],
        ],
      ],
    ]
    if (comparable) sections.push(['Compare means', [['difference', 'Mean difference']]])
    return sections
  }
  if (a.method === 'grouped') return [['By group', quantitativeOptions]]
  if (a.method === 'counts') return [['Two-way table', [['twoWay', 'Proportion (%)']]]]
  return a.numeric ? [['Quantitative', quantitativeOptions]] : [['By category', categoricalOptions]]
}

export function measureLabels(sections) {
  return new Map(
    sections.flatMap(([, items]) => (items === quantitativeOptions ? numericMeasures : items)),
  )
}

export function selection(a) {
  const sections = choices(a)
  const labels = a.method === 'counts' ? new Map(percentageOptions(a)) : measureLabels(sections)
  const { statistics, stat } = a.c
  // Recognize individual means from the original paired-means controls.
  if (a.method === 'scatter') {
    for (const [key, name] of [
      ['meanX', a.xName],
      ['meanY', a.yName],
    ]) {
      labels.set(key, 'Mean of ' + (short(a.xName) === short(a.yName) ? name : short(name)))
    }
  }
  const keys = (statistics ?? (stat ? [stat] : [])).filter((key) => labels.has(key))
  // Earlier configurations used a separate chart checkbox for the line.
  if (a.method === 'scatter' && a.c.line && !keys.includes('line')) keys.push('line')
  const active = keys.includes(stat) ? stat : keys.at(-1)
  return { sections, labels, keys, active }
}

// Changing the denominator changes the meaning of every cell in the table.
export function changePercentage(a, key) {
  if (a.method !== 'counts' || !twoWayPercentages.has(key)) return {}
  return {
    statistics: [key],
    stat: key,
    proportions: [],
    ...(!a.c.interval?.individual && { interval: null }),
  }
}

export function toggleStatistic(a, id) {
  const selected = selection(a)
  if (id === 'twoWay' && a.method === 'counts') {
    if (!selected.keys.length) return changePercentage(a, 'percentX')
    id = undefined
  }
  if (id && !(summaries[id] ?? [id]).every((key) => selected.labels.has(key))) return {}
  const { keys: statistics, active: stat } = toggleMeasures(selected, id)
  const diff = { statistics, stat }
  if (a.method === 'scatter') diff.line = statistics.includes('line')
  if (!statistics.includes('difference')) diff.design = null
  if (!statistics.includes(a.c.compare)) diff.compare = null
  if (a.c.proportions?.length && !statistics.includes(a.c.proportions[0].key)) {
    diff.proportions = []
    if (a.c.interval?.key === 'proportionDifference') diff.interval = null
  }
  if (!statistics.length) Object.assign(diff, { event: null, summaryPair: null })
  return diff
}

export function equation({ intercept, slope }) {
  return 'ŷ = ' + fmt(intercept, 3) + (slope < 0 ? ' − ' : ' + ') + fmt(Math.abs(slope), 3) + 'x'
}

// Keep the same values and rounding throughout the worksheet.
export function scatterValues(a, indices) {
  const { r, c, fit } = a
  const { keys } = selection(a)
  const needsCoefficients = keys.includes('slope') || keys.includes('intercept')
  // A requested line was fitted by analyze(). A coefficient by itself
  // only needs a numeric readout and leaves the plot unchanged.
  const coefficients = needsCoefficients && !c.line ? sampleLine(a) : fit
  const hasDesign = c.design === 'paired' || c.design === 'independent'
  return {
    correlation: fmt(r.r, 3),
    line: fit ? equation(fit) : '—',
    slope: fmt(coefficients?.slope, 3),
    intercept: fmt(coefficients?.intercept, 3),
    meanX: fmt(r.xStats.mean),
    meanY: fmt(r.stats.mean),
    difference: hasDesign
      ? fmt(columnComparison(a, indices, c.design === 'paired').difference)
      : 'Choose design',
  }
}

export function selectedEvent(a) {
  return a.r.freq.some(([name]) => name === a.c.event) ? a.c.event : a.r.freq[0][0]
}

export function plotGuide(a) {
  if (!a.r) return null
  if (a.method === 'explore' && a.c.individual) {
    const { scope, active } = a.c.individual
    if (typeof scope === 'number' && scope !== a.c.y) return null
    if (a.numeric && summaryLayers(a.c.individual.keys)) return null
    if (a.numeric) return ['mean', 'median'].includes(active) ? active : null
    return active === 'proportion' ? { event: selectedEvent(a) } : null
  }
  const { active, keys } = selection(a)
  if (summaryLayers(keys)) return null
  if (!active) return null
  if (!a.numeric) return active === 'proportion' ? { event: selectedEvent(a) } : null
  if (['meanX', 'meanY', 'mean', 'median'].includes(active)) return active
  return null
}
