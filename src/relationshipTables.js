import { uniqueHeaders } from './analysisTables.js'

// Only complete pairs enter the margins. Use a sparse map so an identifier
// with many levels does not create a square array of empty cells.
function contingency({ groups, points }) {
  const columns = new Map(groups.map((x) => [x, { n: 0, counts: new Map() }]))
  const rows = new Map()
  for (const { x, y } of points) {
    const column = columns.get(x)
    column.n++
    column.counts.set(y, (column.counts.get(y) ?? 0) + 1)
    rows.set(y, (rows.get(y) ?? 0) + 1)
  }
  return { rows, columns, n: points.length }
}

const cellMeasures = {
  percentX: ['% of column', (count, row, col) => (col ? (100 * count) / col : null)],
  percentY: ['% of row', (count, row) => (row ? (100 * count) / row : null)],
  percentTotal: ['% of all pairs', (count, row, col, n) => (100 * count) / n],
}

function crossTab(a, key, outcomes, sparse) {
  const [label, measure] = cellMeasures[key]
  const title = {
    percentX: a.yName + ' · % within ' + a.xName,
    percentY: a.xName + ' · % within ' + a.yName,
    percentTotal: a.xName + ' by ' + a.yName + ' · % of all pairs',
  }[key]
  const suffix = ' (' + label + ')'
  return {
    title: title + (sparse ? ' · Observed combinations only' : ''),
    dimensions: sparse ? [a.xName, a.yName] : [a.yName],
    measures: sparse ? [label] : a.groups.map((x) => a.xName + ' = ' + x + suffix),
    display: sparse ? null : a.groups.map((x) => x + ' (%)'),
    fill({ counts }, add) {
      const read = (x, y) => {
        const column = counts.columns.get(x)
        return measure(column?.counts.get(y) ?? 0, counts.rows.get(y), column?.n, counts.n)
      }
      if (sparse) {
        for (const [x, column] of counts.columns)
          for (const y of column.counts.keys()) add([x, y, read(x, y)])
        return
      }
      // Match the shared scales of the heatmap, including unobserved cells.
      for (const y of outcomes) add([y, ...a.groups.map((x) => read(x, y))])
    },
  }
}

function relationshipTable(spec, key, groupNames, samples) {
  const labels = [...groupNames, ...spec.dimensions]
  const headers = [...labels, ...spec.measures]
  const displayHeaders = spec.display && [...labels, ...spec.display]
  const keys = [...labels.map(() => null), ...spec.measures.map(() => key)]
  const rows = [],
    entryIndices = [],
    statuses = []
  samples.forEach((sample, index) => {
    const add = (cells, status) => {
      rows.push([...sample.values, ...cells])
      entryIndices.push(index)
      statuses.push(status ?? null)
    }
    if (!sample.analysis.points.length)
      add(Array(headers.length - groupNames.length).fill(null), 'No complete pairs in this group.')
    else spec.fill(sample, add)
  })
  if (statuses.some(Boolean)) {
    headers.push('Status')
    displayHeaders?.push('Status')
    keys.push(null)
    rows.forEach((row, i) => row.push(statuses[i]))
  }
  const table = { title: spec.title, headers: uniqueHeaders(headers), keys, rows, entryIndices }
  if (displayHeaders) table.displayHeaders = uniqueHeaders(displayHeaders)
  return table
}

export function relationshipTables(a, indices, keys = a.c.statistics ?? []) {
  if (a.method !== 'counts') return []
  const selected = keys.filter((key) => Object.hasOwn(cellMeasures, key))
  if (!selected.length) return []

  const { columns, entries } = a.strata ?? {
    columns: a.group?.columns ?? [],
    entries: [{ values: a.group?.values ?? [], analysis: a, indices }],
  }
  const groupNames = columns.map((i) => a.data.columns[i].name)
  const samples = entries.map(({ values, analysis }) => ({
    values,
    analysis,
    counts: contingency(analysis),
  }))
  const outcomes = a.r?.freq?.map(([name]) => name) ?? a.outcomes
  const cells = a.groups.length * outcomes.length * entries.length
  const sparse = a.groups.length > 100 || cells > Math.max(10000, 2 * a.points.length)
  return selected.map((key) =>
    relationshipTable(crossTab(a, key, outcomes, sparse), key, groupNames, samples),
  )
}
