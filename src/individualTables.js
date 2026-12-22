import { frequencies, summary } from './analysis.js'
import { uniqueHeaders } from './analysisTables.js'
import { categoricalOptions, numericMeasures } from './statistics.js'

const labels = new Map([...numericMeasures, ...categoricalOptions])

// Each variable uses its own available values, even when the plot requires complete pairs.
export function individualTables(a, indices, columns, keys) {
  const { data, strata } = a
  const groups = strata?.entries ?? [{ values: [], indices }]
  const prefix = [...(strata?.columns ?? []).map((i) => data.columns[i].name), 'Variable']
  const numeric = [...new Set(keys)].filter((key) => key !== 'proportion' && labels.has(key))
  const perLevel = keys.includes('proportion')
  const variables = [...new Set(columns ?? data.columns.keys())].filter((i) => {
    const column = data.columns[i]
    return column && (column.type === 'number' ? numeric.length : perLevel)
  })
  const numericRows = []
  const levelRows = []
  for (const group of groups) {
    for (const i of variables) {
      const { name, type } = data.columns[i]
      const values = []
      for (const j of group.indices) {
        const v = data.rows[j][i]
        if (v != null) values.push(v)
      }
      const id = [...group.values, name]
      if (type === 'number') {
        const stats = values.length ? summary(values) : null
        numericRows.push([...id, ...numeric.map((key) => stats?.[key] ?? null)])
      } else {
        for (const [level, count] of frequencies(values)) {
          levelRows.push([...id, level, (100 * count) / values.length])
        }
      }
    }
  }

  function table(title, dimensions, metrics, rows) {
    return {
      title,
      headers: uniqueHeaders([...dimensions, ...metrics.map((key) => labels.get(key))]),
      keys: [...dimensions.map(() => null), ...metrics],
      rows,
    }
  }
  return [
    table('Quantitative variables', prefix, numeric, numericRows),
    table('Category proportions', [...prefix, 'Category'], ['proportion'], levelRows),
  ].filter((table) => table.rows.length)
}
