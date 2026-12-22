export function sum(values, fn = (value) => value) {
  let total = 0,
    correction = 0
  for (let i = 0; i < values.length; i++) {
    const value = fn(values[i], i) - correction
    const next = total + value
    correction = next - total - value
    total = next
  }
  return total
}

// Keep a constant column exact, including repeated decimal values.
function average(values) {
  return values.every((v) => v === values[0]) ? values[0] : sum(values) / values.length
}

export function moments(values) {
  const n = values.length
  // Keep the residual offset for centering. Adding it back to a rounded
  // mean can round twice, even for an exactly representable integer sum.
  const mean = average(values)
  const offset = sum(values, (value) => value - mean) / n
  const center = (value) => value - mean - offset
  const ss = sum(values, (value) => center(value) ** 2)
  return { n, mean, ss, sd: n > 1 ? Math.sqrt(ss / (n - 1)) : null, center }
}

// These readouts describe the observed sample without invoking an inference procedure.
export function sampleLine(a) {
  if (a.method !== 'scatter' || !a.r) return null
  const { xStats, stats, r } = a.r
  if (!xStats.sd || (stats.sd !== 0 && r == null)) return null
  // A horizontal line still has a well-defined slope when correlation is undefined.
  const slope = stats.sd === 0 ? 0 : (r * stats.sd) / xStats.sd
  const intercept = stats.mean - slope * xStats.mean
  return Number.isFinite(slope) && Number.isFinite(intercept) ? { slope, intercept } : null
}

export function availableColumn(a, column, indices = a.indices) {
  const values = []
  for (const i of indices) {
    const v = a.data.rows[i][column]
    if (v != null) values.push(v)
  }
  return values
}

function columnMean(a, indices, column) {
  const values = availableColumn(a, column, indices)
  return { mean: values.length ? average(values) : null, n: values.length }
}

export function columnComparison(a, indices, paired) {
  if (paired) {
    const n = a.points.length
    // Match the paired procedure by averaging differences within complete rows.
    const differences = a.points.map(({ y, x }) => y - x)
    return {
      first: { mean: a.r?.stats.mean ?? null, n },
      second: { mean: a.r?.xStats.mean ?? null, n },
      difference: n ? average(differences) : null,
    }
  }
  // Independent columns may have unmatched values missing from the scatterplot.
  const first = columnMean(a, indices, a.c.y)
  const second = columnMean(a, indices, a.c.x)
  return { first, second, difference: first.n && second.n ? first.mean - second.mean : null }
}

export function groupRows(a, stat, event) {
  if (!a.r || !a.groups.length) return []
  if (a.method === 'grouped') {
    return a.r.byGroup.map(([name, stats]) => ({ name, n: stats.n, value: stats[stat], count: null }))
  }
  const groups = new Map(a.groups.map((name) => [name, { name, n: 0, count: 0 }]))
  for (const { x, y } of a.points) {
    const group = groups.get(x)
    group.n++
    if (y === event) group.count++
  }
  return Array.from(groups.values(), (group) => ({ ...group, value: group.count / group.n }))
}
