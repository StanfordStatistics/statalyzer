import { uniqueHeaders } from './analysisTables.js'
import { selectedEvent, twoWayPercentages } from './statistics.js'

export { twoWayPercentages }

// A selection names a cell, not its displayed percentage or its row number.
// The same selection is evaluated independently in every analysis group.
export function cellPosition(cells, target) {
  return cells.findIndex(
    (cell) => cell.key === target.key && cell.group === target.group && cell.outcome === target.outcome,
  )
}

export function selectProportion(cells, target) {
  if (cells[0]?.key !== target.key) return [target]
  const index = cellPosition(cells, target)
  if (index >= 0) return cells.filter((_, i) => i !== index)
  return [cells[0], target]
}

export function percentageLabel(a, cell) {
  const x = a.xName + ' = ' + cell.group
  const y = a.yName + ' = ' + cell.outcome
  if (cell.key === 'percentTotal') return x + ' and ' + y
  return cell.key === 'percentY' ? x + ' within ' + y : y + ' within ' + x
}

export function percentageSample(a, { key, group, outcome }) {
  const sample = []
  for (const { x, y } of a.points) {
    if (key === 'percentX' && x !== group) continue
    if (key === 'percentY' && y !== outcome) continue
    sample.push(Number(x === group && y === outcome))
  }
  return sample
}

// Within a column, within a row, or over all complete pairs, two different
// cells can count mutually exclusive outcomes for the same observations.
export function percentageComparison(a, cells) {
  const [first, second] = cells
  const sameX = first.group === second.group
  const sameY = first.outcome === second.outcome
  const shared = first.key === 'percentTotal' || (first.key === 'percentX' ? sameX : sameY)
  const names = cells.map((cell) =>
    sameX ? cell.outcome : sameY ? cell.group : cell.outcome + ' · ' + cell.group,
  )
  const common = sameX ? a.xName + ' = ' + first.group : sameY ? a.yName + ' = ' + first.outcome : ''
  const basis = first.key === 'percentX' ? a.xName : a.yName
  let label = names.join(' − ')
  if (first.key === 'percentTotal') label = [common, label, 'of all pairs'].filter(Boolean).join(' · ')
  else if (shared) label += ' within ' + common
  else if (common) label = common + ' · ' + label + ' within ' + basis
  else label = cells.map((cell) => percentageLabel(a, cell)).join(' − ')
  return { names, common, label, shared, samples: (b) => cells.map((cell) => percentageSample(b, cell)) }
}

// Computing the difference is descriptive. No confidence limits are calculated
// until the student clicks a difference in this table.
export function differenceTable(a, cells) {
  const { columns, entries } = a.strata ?? { columns: [], entries: [{ values: [], analysis: a }] }
  const { names, common, label, samples } = percentageComparison(a, cells)
  const prefix = columns.map((i) => a.data.columns[i].name)
  const headers = [
    ...prefix,
    ...cells.map((cell) => percentageLabel(a, cell) + ' (%)'),
    'Difference (pp)',
  ]
  const displayHeaders = [
    ...prefix,
    ...names.map((name, i) => i + 1 + ' · ' + name + ' (%)'),
    'Difference (pp)',
  ]
  const keys = [...prefix.map(() => null), null, null, 'proportionDifference']
  const rows = entries.map(({ analysis, values }) => {
    const [p, q] = samples(analysis).map((s) =>
      s.length ? s.reduce((total, v) => total + v, 0) / s.length : null,
    )
    return [
      ...values,
      p == null ? null : 100 * p,
      q == null ? null : 100 * q,
      p == null || q == null ? null : 100 * (p - q),
    ]
  })
  if (rows.some((row) => row.at(-1) == null)) {
    headers.push('Status')
    displayHeaders.push('Status')
    keys.push(null)
    for (const row of rows) row.push(row.at(-1) == null ? 'Both percentages need observations.' : null)
  }
  return {
    title: 'Difference in proportions · ' + label,
    common,
    groupColumns: columns.length,
    comparison: true,
    headers: uniqueHeaders(headers),
    displayHeaders: uniqueHeaders(displayHeaders),
    keys,
    rows,
  }
}

// Preserve the meaning of saved single-event worksheets when the picker
// no longer offers the old controls. Do not rewrite the stored snapshot.
export function restorePercentages(a) {
  const { c } = a
  const old = c.statistics ?? (c.stat ? [c.stat] : [])
  const convert = (key) => (key === 'proportion' ? 'percentX' : key)
  const statistics = [...new Set(old.map(convert))].filter((key) => twoWayPercentages.has(key))
  const event = c.event ?? (a.r && selectedEvent(a))
  const groups = c.summaryPair ?? (a.groups.length === 2 ? a.groups : [])
  const proportions =
    c.compare === 'proportion' && statistics.includes('percentX') && event != null
      ? groups.filter((g) => g != null).map((group) => ({ key: 'percentX', group, outcome: event }))
      : []
  let interval = c.interval
  if (interval?.key === 'proportion' && !interval.individual) interval = { ...interval, key: 'percentX' }
  return {
    ...c,
    statistics,
    stat: statistics.includes(convert(c.stat)) ? convert(c.stat) : statistics.at(-1),
    interval,
    proportions,
    compare: null,
    summaryPair: null,
    event: null,
  }
}
