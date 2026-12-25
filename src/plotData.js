import { summary, extent, buckets, short, frequencies } from './analysis.js'
import { scalesFor } from './encodings.js'
import { addPlotSummaries } from './plotSummaries.js'

export function plotData(a, type) {
  return preparePlot(a, type)
}

// Positions in a.points also index fitted values and residuals. The original
// row number remains on the point for selection, even after filtering.
export function facetPlotData(a, globalD, indices) {
  return preparePlot(a, globalD.type, globalD, indices)
}

// A facet contains only some of the worksheet's groups. Use source row IDs
// (also for stacked samples), never the display labels or palette indices.
function splitRows(strata, points) {
  const groups = new Map()
  for (const point of points) {
    const index = strata.byRow.get(point.i)
    if (!groups.has(index)) groups.set(index, { entry: strata.entries[index], rows: [] })
    groups.get(index).rows.push(point)
  }
  // Keep the same side-by-side ordering even when categories first occur
  // in a different order within each axis level.
  return [...groups.keys()].sort((a, b) => a - b).map((index) => groups.get(index))
}

// Keep empty groups so each color occupies the same position in every facet.
function byColor(points, scale) {
  const groups = new Map(scale.entries.map((entry) => [entry.value, { ...entry, rows: [] }]))
  for (const p of points) groups.get(scale.get(p.i)).rows.push(p)
  return [...groups.values()]
}

// Color takes the series position in a grouped chart. If there are two
// categorical axes, keep both visible even when color is a third variable.
function barCategory(a) {
  const { c, xName, yName } = a
  if (!a.groups.length || c.color === c.x) return { column: c.y, name: yName, read: (p) => p.y }
  if (c.color === c.y) return { column: c.x, name: xName, read: (p) => p.x }
  const part = (s) => String(s).replaceAll('·', '··')
  return { name: xName + ' · ' + yName, read: (p) => part(p.x) + ' · ' + part(p.y) }
}

function groupedBars(a, opts, pooled) {
  const { type, points, scales } = opts
  const category = pooled?.barCategory ?? barCategory(a)
  opts.barCategory = category
  opts.xName = category.name
  opts.yName = type === 'Bar chart' ? 'Count' : 'Percent'
  opts.labels = pooled?.labels ?? frequencies(points.map(category.read)).map(([label]) => label)
  opts.barGroups = byColor(points, scales.color).map(({ label, value, rows }, j) => {
    const counts = new Map(frequencies(rows.map(category.read)))
    const marks = opts.labels.slice(0, 20).map((name, i) => {
      const n = counts.get(name) ?? 0
      const height = type === 'Bar chart' ? n : rows.length ? (100 * n) / rows.length : 0
      return { i, j, label: name, n, height }
    })
    return { label, value, marks }
  })
  opts.marks = opts.barGroups.flatMap((group) => group.marks)
  opts.y = [0, ...opts.marks.map((m) => m.height)]
}

function preparePlot(a, type, pooled, indices) {
  const { c, r, xName, yName } = a
  const subset = (values) => (indices && values ? indices.map((i) => values[i]) : values)
  const points = subset(a.points),
    x = subset(a.x),
    y = subset(a.y)
  const scales = pooled?.scales ?? scalesFor(a, type)
  const opts = {
    type,
    points,
    scales,
    xName,
    yName,
    x,
    y,
    marks: [],
    labels: [],
    rowLabels: [],
    legend: [],
  }
  // Analysis roles are independent of the user's choice of screen axes.
  const singleOnY = c.axes?.x === -1 && c.axes.y === c.y
  opts.horizontal =
    !c.wide &&
    a.method !== 'pairedT' &&
    ((singleOnY && ['Histogram', 'Bar chart', 'Relative frequency'].includes(type)) ||
      (c.axes?.x === c.y && ['Box plot', 'Dot plot', 'Group means'].includes(type)))
  if (['Scatterplot', 'Residual plot', 'Fitted vs. observed'].includes(type)) {
    opts.scatter = true
    if (type !== 'Scatterplot') {
      opts.x = subset(r.fitted)
      opts.xName = 'Fitted ' + short(yName).toLowerCase()
      if (type === 'Residual plot') {
        opts.y = subset(r.residuals)
        opts.yName = 'Residual'
      }
    } else if (a.strata) {
      opts.series = splitRows(a.strata, points).map(({ entry, rows }) => {
        const { fit, r, x, error } = entry.analysis
        const series = { entry, row: rows[0].i }
        if (r?.xStats && r.stats) series.center = [r.xStats.mean, r.stats.mean]
        if (c.line && !error && fit && Number.isFinite(fit.slope) && Number.isFinite(fit.intercept)) {
          series.fit = fit
          series.domain = extent(x)
          if (c.band && fit.df > 0 && !fit.prediction?.exact) series.predictorStats = summary(x)
        }
        return series
      })
    } else {
      if (r.stats && r.xStats && points.length) {
        opts.center = pooled ? [summary(x).mean, summary(y).mean] : [r.xStats.mean, r.stats.mean]
      }
      // Without a categorical grouping, all panels share one model.
      if (c.line && c.band && a.fit?.df > 0) opts.predictorStats = pooled?.predictorStats ?? summary(a.x)
    }
    if (scales.color) opts.legend = scales.color.entries.map(({ label }) => label)
  } else if (type === 'Heatmap') {
    const groups = r.groups ?? a.groups
    const outcomes = r.freq?.map(([label]) => label) ?? a.outcomes
    opts.labels = groups.slice(0, 20)
    opts.rowLabels = outcomes.slice(0, 8)
    opts.truncated = groups.length > opts.labels.length || outcomes.length > opts.rowLabels.length
    const columns = new Map(opts.labels.map((g) => [g, { total: 0, counts: new Map() }]))
    for (const p of points) {
      const column = columns.get(p.x)
      if (!column) continue
      column.total++
      column.counts.set(p.y, (column.counts.get(p.y) ?? 0) + 1)
    }
    opts.cells = opts.labels.flatMap((g, i) => {
      const { total, counts } = columns.get(g)
      return opts.rowLabels.map((outcome, j) => ({ i, j, n: counts.get(outcome) ?? 0, total }))
    })
    opts.maxCount = pooled?.maxCount ?? Math.max(1, ...opts.cells.map((cell) => cell.n))
  } else if (scales.color && ['Bar chart', 'Relative frequency'].includes(type)) {
    groupedBars(a, opts, pooled)
  } else if (['Bar chart', 'Relative frequency'].includes(type)) {
    opts.labels =
      pooled?.labels ?? (a.groups.length ? (r.groups ?? a.groups) : frequencies(y).map((v) => v[0]))
    const binaryEvent = a.groups.length && r.success != null
    const series = binaryEvent ? [r.success, null] : a.groups.length ? a.outcomes : [null]
    opts.legend = binaryEvent
      ? [r.success, 'All other outcomes']
      : series[0] == null
        ? []
        : series.slice(0, 8)
    opts.xName = a.groups.length ? xName : yName
    opts.yName = type === 'Bar chart' ? 'Count' : 'Percent'
    opts.y = [0]
    opts.labels.slice(0, 20).forEach((label, i) => {
      const group = points.filter((p) => (a.groups.length ? p.x : p.y) === label)
      let base = 0
      series.slice(0, 8).forEach((s, j) => {
        const n =
          s == null
            ? binaryEvent
              ? group.filter((p) => p.y !== r.success).length
              : group.length
            : group.filter((p) => p.y === s).length
        const total = a.groups.length ? group.length : points.length
        const height = type === 'Bar chart' ? n : total ? (n / total) * 100 : 0
        opts.marks.push({ i, j, label, s, n, base, height })
        base += height
      })
      opts.y.push(base)
    })
    opts.truncated = series.length > 8
  } else if (
    ['Histogram', 'Differences', 'Null distribution', 'Bootstrap distribution'].includes(type)
  ) {
    const simulated = type.endsWith('distribution')
    const values = simulated ? r.simulated : type === 'Differences' ? y.map((v, i) => v - x[i]) : y
    opts.xName = simulated
      ? x
        ? 'Difference in means'
        : 'Sample mean'
      : type === 'Differences'
        ? short(yName) + ' − ' + short(xName)
        : yName
    opts.yName = simulated ? 'Repetitions' : 'Count'
    const domain = pooled?.binDomain ?? extent(values)
    opts.binDomain = domain
    if (type === 'Histogram' && points.length) {
      if (a.strata) {
        opts.series = splitRows(a.strata, points).map(({ entry, rows }) => ({
          entry,
          row: rows[0].i,
          stats: entry.analysis.r?.stats,
        }))
      } else if (r.stats) opts.stats = pooled ? summary(y) : r.stats
    }
    opts.bins = buckets(
      values,
      pooled?.bins.length ?? (c.bins || Math.min(40, Math.max(5, Math.round(Math.sqrt(values.length))))),
      domain,
    )
    opts.binWidth = (domain[1] - domain[0]) / opts.bins.length || 1
    opts.reference = simulated ? r.estimate : undefined
    if (scales.color && !simulated) {
      opts.histograms = byColor(points, scales.color).map(({ label, value, rows }) => ({
        label,
        value,
        bins: buckets(
          rows.map((p) => (type === 'Differences' ? p.y - p.x : p.y)),
          opts.bins.length,
          domain,
        ),
      }))
    }
    opts.y = [0, ...(opts.histograms ?? [opts]).flatMap(({ bins }) => bins.map((b) => b.n))]
    opts.x = [opts.bins[0].lo, opts.bins.at(-1).hi]
    if (simulated) opts.x.push(r.estimate)
  } else if (type === 'Paired values') {
    opts.labels = [short(yName), short(xName)]
    opts.yName = 'Value'
    opts.xName = ''
    opts.y = y.concat(x)
  } else {
    opts.labels = r.groups ?? (a.groups.length ? a.groups : ['All rows'])
    opts.xName = xName || ''
    // Quantitative facets split observations visually, while a summary is
    // still calculated over the entire corresponding categorical group.
    const stats = (rows, index, entry) => {
      const global =
        pooled?.inline && pooled.samples.find((s, i) => (s.index ?? i) === index && s.entry === entry)
      return global ? { ...global, rows } : { rows, ...summary(rows.map((p) => p.y)) }
    }
    opts.samples = opts.labels.slice(0, 20).flatMap((g, i) => {
      const rows = x ? points.filter((p) => p.x === g) : points
      if (a.strata) {
        const groups = splitRows(a.strata, rows)
        return groups.map(({ entry, rows }, j) => ({
          entry,
          ...stats(rows, i, entry),
          row: rows[0].i,
          index: i,
          position: i - 0.5 + (j + 0.5) / groups.length,
          width: 1 / groups.length,
        }))
      }
      if (!rows.length) return { rows, n: 0 }
      return stats(rows, i)
    })
  }
  if (opts.labels.length > 20) {
    opts.labels = opts.labels.slice(0, 20)
    opts.truncated = true
  }
  if (opts.horizontal) {
    ;[opts.xName, opts.yName] = [opts.yName, opts.xName]
    ;[opts.x, opts.y] = [opts.y, opts.x]
  }
  // Keep all display domains fixed across panels. A local proportion can
  // exceed the largest pooled proportion, so allow the full percentage scale.
  if (pooled) {
    opts.truncated = pooled.truncated
    opts.xDomain = pooled.xDomain
    opts.yDomain = pooled.yDomain
    if (type === 'Relative frequency') opts[opts.horizontal ? 'xDomain' : 'yDomain'] = [0, 100]
  } else {
    if (opts.horizontal || !opts.labels.length) opts.xDomain = extent(opts.x)
    if (!(opts.horizontal ? opts.labels : opts.rowLabels).length) opts.yDomain = extent(opts.y)
  }
  addPlotSummaries(a, opts, pooled)
  return opts
}
