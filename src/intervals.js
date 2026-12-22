import { fmt } from './analysis.js'
import { uniqueHeaders } from './analysisTables.js'
import { meanInterval, proportionInterval } from './inference.js'
import { availableColumn } from './sample.js'
import {
  percentageComparison,
  percentageLabel,
  percentageSample,
  twoWayPercentages,
} from './proportions.js'

const percentages = new Set(['proportion', ...twoWayPercentages, 'proportionDifference'])
const eligible = new Set(['mean', 'meanX', 'meanY', 'difference', 'meanDifference', ...percentages])

// Identify the estimate by its source columns and categories, never a row
// number. Sorting, filtering or renaming a variable can move a table cell.
export function intervalTarget(a, table, column, row) {
  const key = table.keys[column]
  if (!eligible.has(key) || !Number.isFinite(row[column])) return null
  const offset = a.strata?.columns.length ?? 0
  const first = row[offset]
  const second = row[offset + 1]
  if (table.individual) {
    const variable = a.data.columns.findIndex((c) => c.name === first)
    return { key, individual: true, variable, ...(key === 'proportion' && { outcome: second }) }
  }
  if (key === 'mean') {
    if (a.method === 'scatter') return { key, variable: first === a.xName ? a.c.x : a.c.y }
    return { key, group: first }
  }
  if (twoWayPercentages.has(key)) {
    // A large two-way table is stored in long form with one row per cell.
    if (!table.displayHeaders) return { key, group: first, outcome: second }
    return { key, group: a.groups[column - offset - 1], outcome: first }
  }
  return { key }
}

export function sameEstimate(a, b) {
  return (
    !!a &&
    !!b &&
    a.key === b.key &&
    a.individual === b.individual &&
    a.variable === b.variable &&
    a.group === b.group &&
    a.outcome === b.outcome
  )
}

// A heading is a shortcut only when it has an unambiguous meaning.
// A column of group means needs a click on the specific group's estimate.
export function estimateColumns(a, table, current) {
  return table.keys.map((key, column) => {
    if (!eligible.has(key)) return null
    let first,
      multiple = false,
      selected = false
    for (const row of table.rows) {
      const target = intervalTarget(a, table, column, row)
      if (!target) continue
      first ??= target
      if (!sameEstimate(first, target)) multiple = true
      if (sameEstimate(current, target)) selected = true
      if (multiple && (selected || current?.key !== key)) break
    }
    return first ? { single: multiple ? null : first, selected } : null
  })
}

const indicators = (values, event) => values.map((v) => Number(v === event))

// Reproduce the denominator of the clicked cell. Variable summaries use
// available cells. Relationship summaries use pairs, except when the user
// has explicitly specified two independent columns.
function specification(a, target, proportions) {
  const { key, variable, group, outcome } = target
  const { c, xName, yName } = a
  const name = a.data.columns[variable]?.name
  if (target.individual)
    return {
      label: outcome == null ? name : name + ' = ' + outcome,
      samples: (b) => {
        const values = availableColumn(b, variable)
        return [outcome == null ? values : indicators(values, outcome)]
      },
    }
  if (key === 'difference') {
    const paired = c.design === 'paired'
    return {
      label: yName + ' − ' + xName,
      paired,
      samples: (b) =>
        paired
          ? [b.points.map(({ y, x }) => y - x)]
          : [availableColumn(b, c.y), availableColumn(b, c.x)],
    }
  }
  if (a.method === 'scatter') {
    const x = key === 'meanX' || variable === c.x
    return { label: (x ? xName : yName) + ' · Complete pairs', samples: (b) => [x ? b.x : b.y] }
  }
  if (key === 'meanDifference') {
    const pair = c.summaryPair ?? a.groups
    return {
      label: yName + ' · ' + pair.join(' − '),
      samples: (b) => pair.map((g) => b.points.filter((p) => p.x === g).map((p) => p.y)),
    }
  }
  if (key === 'proportionDifference') return percentageComparison(a, proportions)
  if (twoWayPercentages.has(key))
    return { label: percentageLabel(a, target), samples: (b) => [percentageSample(b, target)] }
  return {
    label: yName + ' · ' + xName + ' = ' + group,
    samples: (b) => [b.points.filter((p) => p.x === group).map((p) => p.y)],
  }
}

export function intervalTable(a, target, confidence = a.c.confidence, proportions = a.c.proportions) {
  const { label, paired, shared, samples } = specification(a, target, proportions)
  const percent = percentages.has(target.key)
  const difference = ['difference', 'meanDifference', 'proportionDifference'].includes(target.key)
  const unit = percent ? (difference ? ' (pp)' : ' (%)') : ''
  const measure = (percent ? 'Proportion' : 'Mean') + (difference ? ' difference' : '')
  const standard = percent
    ? shared
      ? 'Multinomial z'
      : difference
        ? 'Unpooled z'
        : 'Wilson score'
    : paired
      ? 'Paired t'
      : difference
        ? 'Welch’s t'
        : 'One-sample t'
  const level = fmt(100 * confidence, 4) + '%'
  const { columns, entries } = a.strata ?? { columns: [], entries: [{ values: [], analysis: a }] }
  const prefix = columns.map((i) => a.data.columns[i].name)
  const headers = [
    ...prefix,
    measure + ' · ' + label + unit,
    level + ' lower' + unit,
    level + ' upper' + unit,
  ]
  const displayHeaders = [
    ...prefix,
    (difference ? 'Difference' : measure) + unit,
    'Lower' + unit,
    'Upper' + unit,
  ]
  // The selected proportion and the interval use the same display precision.
  // The CSV always retains the original numbers.
  const keys = [...prefix.map(() => null), ...Array(3).fill(percent ? target.key : null)]
  const statuses = []
  const methods = []
  const rows = entries.map(({ values, analysis }) => {
    const data = samples(analysis)
    let result
    if (data.some((sample) => !sample.length))
      result = { status: difference && !paired ? 'Both groups need observations.' : 'No observations.' }
    else {
      try {
        result = percent ? proportionInterval(data, confidence, shared) : meanInterval(data, confidence)
      } catch (error) {
        result = { status: error.message }
      }
    }
    methods.push(result.ci ? (result.method ?? standard) : null)
    statuses.push(result.status ?? null)
    const scale = (value) => (value == null ? null : value * (percent ? 100 : 1))
    return [...values, scale(result.estimate), scale(result.ci?.[0]), scale(result.ci?.[1])]
  })
  const used = new Set(methods.filter(Boolean))
  if (used.size > 1) {
    headers.push('Method')
    displayHeaders.push('Method')
    keys.push(null)
    rows.forEach((row, i) => row.push(methods[i]))
  }
  const method = used.size > 1 ? 'Method by group' : (methods.find(Boolean) ?? standard)
  if (statuses.some(Boolean)) {
    headers.push('Status')
    displayHeaders.push('Status')
    keys.push(null)
    rows.forEach((row, i) => row.push(statuses[i]))
  }
  // Put the clicked stratum in view even if it came from a later page.
  if (columns.length && target.focus?.length === columns.length) {
    const index = rows.findIndex((row) => target.focus.every((v, i) => row[i] === v))
    if (index > 0) rows.unshift(...rows.splice(index, 1))
  }
  return {
    title: level + ' confidence interval for ' + measure.toLowerCase() + ' · ' + label,
    measure,
    label,
    method,
    keys,
    headers: uniqueHeaders(headers),
    displayHeaders,
    rows,
  }
}
