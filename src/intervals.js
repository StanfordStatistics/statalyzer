import { fmt } from './analysis.js'
import { uniqueHeaders } from './analysisTables.js'
import { meanInterval, proportionInterval } from './inference.js'
import { availableColumn, moments } from './sample.js'
import { comparableMeans } from './statistics.js'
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

// Include the clicked stratum in a cell's identity. A mean or percentage
// can occur several times with identical labels in a faceted table.
export function cellTarget(a, table, i, row) {
  const target = intervalTarget(a, table, i, row)
  if (!target) return null
  return { ...target, focus: row.slice(0, a.strata?.columns.length ?? 0) }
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

function sameStratum(left, right) {
  const a = left.focus ?? []
  const b = right.focus ?? []
  return a.length === b.length && a.every((v, i) => v === b[i])
}

function selectedCells(interval) {
  return interval?.cells ?? (interval ? [interval] : [])
}

// A within-group question still makes sense after changing the grouping.
// A comparison between two particular colors or facets loses its inputs.
export function regroupInterval(interval) {
  if (!interval) return interval
  const { cells } = interval
  if (cells && !sameStratum(...cells)) return null
  const clearFocus = (cell) => ({ ...cell, focus: [] })
  return cells ? { ...clearFocus(interval), cells: cells.map(clearFocus) } : clearFocus(interval)
}

export function selectionOrder(interval, target) {
  return (
    selectedCells(interval).findIndex(
      (cell) => sameEstimate(cell, target) && (!cell.focus?.length || sameStratum(cell, target)),
    ) + 1
  )
}

export function canCompare(a, first, second) {
  if (!first || !second || first.key !== second.key || first.individual !== second.individual)
    return false
  // A heading can refer to all strata, whereas a number identifies one row.
  if (sameEstimate(first, second) && (!first.focus?.length || sameStratum(first, second))) return false
  if (first.key === 'mean') {
    if (first.variable === second.variable) return true
    return a.method === 'scatter' && comparableMeans(a)
  }
  if (first.key === 'proportion') return first.variable === second.variable
  return twoWayPercentages.has(first.key)
}

// A first click is already a complete request for a single interval. A second
// compatible cell promotes it to an ordered comparison in the same undo step.
export function selectEstimate(a, current, target) {
  const cells = selectedCells(current)
  const order = selectionOrder(current, target)
  if (order) return cells.find((_, i) => i !== order - 1) ?? null
  let first = cells[0]
  if (!canCompare(a, first, target)) return target
  if (!first.focus?.length && target.focus?.length) first = { ...first, focus: target.focus }
  const pair = {
    key: first.key === 'mean' ? 'meanDifference' : 'proportionDifference',
    cells: [first, target],
    individual: first.individual,
    focus: first.focus,
  }
  if (comparesColumns(pair)) pair.design = current?.design ?? a.c.design
  return pair
}

export function comparesColumns(target) {
  const [left, right] = target?.cells ?? []
  return !!left && left.variable !== right.variable && sameStratum(left, right)
}

// A heading is a shortcut only when it has an unambiguous meaning.
// A column of group means needs a click on the specific group's estimate.
export function estimateColumns(a, table, current) {
  const selectedTargets = selectedCells(current)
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
      if (selectedTargets.some((cell) => sameEstimate(cell, target))) selected = true
      if (multiple && (selected || !selectedTargets.some((cell) => cell.key === key))) break
    }
    return first ? { single: multiple ? null : first, selected } : null
  })
}

const indicators = (values, event) => values.map((v) => Number(v === event))

function comparison(a, target) {
  const { cells } = target
  const [left, right] = cells
  const specs = cells.map((c) => specification(a, c))
  const sample = (analysis, i) => specs[i].samples(analysis)[0]
  // Selecting values in different facets or colors asks about those two
  // disjoint sets of rows. A within-panel comparison repeats in each panel.
  if (!sameStratum(left, right)) {
    const { columns, entries } = a.strata ?? { columns: [], entries: [] }
    const groups = cells.map((cell) => entries.find((e) => sameStratum(cell, { focus: e.values })))
    const same = sameEstimate(left, right)
    const names = cells.map((cell, i) =>
      same ? cell.focus.join(' · ') : [...cell.focus, specs[i].label].join(' · '),
    )
    const by = columns.map((i) => a.data.columns[i].name).join(' × ')
    return {
      names,
      label: [same && specs[0].label, by, names.join(' − ')].filter(Boolean).join(' · '),
      across: true,
      samples: () => groups.map((entry, i) => (entry ? sample(entry.analysis, i) : [])),
    }
  }
  if (twoWayPercentages.has(left.key)) return percentageComparison(a, cells)
  if (comparesColumns(target)) {
    if (!['paired', 'independent'].includes(target.design)) return null
    const paired = target.design === 'paired'
    const names = cells.map((cell) => a.data.columns[cell.variable].name)
    return {
      names,
      label: names.join(' − ') + (paired ? ' · Complete pairs' : ' · Independent samples'),
      paired,
      samples: (b) =>
        cells.map(({ variable }) =>
          paired ? b.points.map((p) => (variable === b.c.x ? p.x : p.y)) : availableColumn(b, variable),
        ),
    }
  }
  const shared = left.key === 'proportion'
  const names = cells.map((cell) => (shared ? cell.outcome : cell.group))
  return {
    names,
    shared,
    label: (shared ? a.data.columns[left.variable].name : a.yName) + ' · ' + names.join(' − '),
    samples: (b) => [sample(b, 0), sample(b, 1)],
  }
}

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
  const spec = target.cells ? comparison(a, target) : specification(a, target, proportions)
  if (!spec) return null
  const { label, paired, shared, samples } = spec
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
  const { columns, entries } = (!spec.across && a.strata) || {
    columns: [],
    entries: [{ values: [], analysis: a }],
  }
  const prefix = columns.map((i) => a.data.columns[i].name)
  const terms = target.cells
    ? spec.names.map((name, i) => i + 1 + ' · ' + name + (percent ? ' (%)' : ''))
    : []
  const headers = [
    ...prefix,
    ...terms,
    measure + ' · ' + label + unit,
    level + ' lower' + unit,
    level + ' upper' + unit,
  ]
  const displayHeaders = [
    ...prefix,
    ...terms,
    (difference ? 'Difference' : measure) + unit,
    'Lower' + unit,
    'Upper' + unit,
  ]
  // The selected proportion and the interval use the same display precision.
  // The CSV always retains the original numbers.
  const keys = [
    ...prefix.map(() => null),
    ...terms.map(() => (percent ? 'proportion' : null)),
    ...Array(3).fill(percent ? target.key : null),
  ]
  const statuses = []
  const methods = []
  const rows = entries.map(({ values, analysis }) => {
    const data = samples(analysis)
    let result
    if (data.some((sample) => !sample.length))
      result = { status: difference && !paired ? 'Both groups need observations.' : 'No observations.' }
    else {
      try {
        const values = paired && target.cells ? [data[0].map((v, i) => v - data[1][i])] : data
        result = percent
          ? proportionInterval(data, confidence, shared)
          : meanInterval(values, confidence)
      } catch (error) {
        result = { status: error.message }
      }
    }
    methods.push(result.ci ? (result.method ?? standard) : null)
    statuses.push(result.status ?? null)
    const scale = (value) => (value == null ? null : value * (percent ? 100 : 1))
    const estimates = terms.map((_, i) => (data[i].length ? scale(moments(data[i]).mean) : null))
    return [
      ...values,
      ...estimates,
      scale(result.estimate),
      scale(result.ci?.[0]),
      scale(result.ci?.[1]),
    ]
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
    ...(target.cells && { comparison: true, groupColumns: columns.length }),
    keys,
    headers: uniqueHeaders(headers),
    displayHeaders,
    rows,
  }
}
