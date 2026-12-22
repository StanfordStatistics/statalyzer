import { axesOf } from './axes.js'
import { summary } from './analysis.js'
import { summaryLayers } from './statistics.js'

// The ends of a sample SD bar can lie outside the observations. Include
// the entire bar, and use the same expanded domain in every facet.
function includeSummary(domain, stats, layers) {
  if (layers.fiveNumber) {
    domain[0] = Math.min(domain[0], stats.min)
    domain[1] = Math.max(domain[1], stats.max)
  }
  if (layers.meanSd) {
    const sd = stats.sd ?? 0
    domain[0] = Math.min(domain[0], stats.mean - sd)
    domain[1] = Math.max(domain[1], stats.mean + sd)
  }
}

// The individual table counts each column separately, including observations
// missing the other axis. Never substitute complete-pair means or quartiles.
function individualStats(a, column) {
  if (a.r.n === a.total) return column === a.c.y ? a.r.stats : a.r.xStats
  return summary(a.indices.map((i) => a.data.rows[i][column]).filter((v) => v != null))
}

function marginalGroups(a, column) {
  if (!a.strata) return [{ stats: individualStats(a, column) }]
  return a.strata.entries.flatMap((entry) => {
    const b = entry.analysis
    if (!b.points.length) return []
    return [{ entry, row: b.points[0].i, stats: individualStats(b, column) }]
  })
}

// Group summaries sit next to each set of dots. An individual summary belongs
// on its own axis, even if the plot also contains a second measurement.
export function addPlotSummaries(a, d, pooled) {
  if (!a.numeric || !['explore', 'grouped', 'scatter'].includes(a.method)) return
  const { c } = a
  const axes = axesOf(c)
  const individual = c.individual ?? (a.method === 'explore' ? { keys: c.statistics } : null)
  const layers = summaryLayers(individual?.keys ?? [])
  const includes = (i) =>
    i >= 0 &&
    a.data.columns[i].type === 'number' &&
    (typeof individual?.scope !== 'number' || individual.scope === i)

  if (d.type === 'Dot plot') {
    const inline = a.method === 'grouped' ? summaryLayers(c.statistics ?? []) : includes(c.y) && layers
    if (inline) {
      d.inline = inline
      if (!pooled) {
        const domain = d.horizontal ? d.xDomain : d.yDomain
        for (const stats of d.samples) if (stats.n) includeSummary(domain, stats, inline)
      }
    }
    if (a.method === 'explore') return
  }
  if (!layers) return
  const represented =
    pooled && a.strata && new Set(d.points.map((p) => a.strata.entries[a.strata.byRow.get(p.i)]))
  for (const [axis, column] of Object.entries(axes)) {
    if (!includes(column)) continue
    const all = pooled?.marginals?.[axis]?.groups ?? marginalGroups(a, column)
    const groups = represented ? all.filter((g) => represented.has(g.entry)) : all
    if (!groups.length) continue
    d.marginals ??= {}
    d.marginals[axis] = { ...layers, groups }
    if (!pooled) {
      for (const { stats } of groups) includeSummary(d[axis + 'Domain'], stats, layers)
    }
  }
}

export function summaryLabels(d) {
  const layers = [d.inline, ...Object.values(d.marginals ?? {})].filter(Boolean)
  const parts = []
  if (layers.some((layer) => layer.meanSd)) parts.push(['meanSd', 'Mean ± 1 sample SD'])
  if (layers.some((layer) => layer.fiveNumber))
    parts.push(['fiveNumber', 'Box plot · Min, Q1, median, Q3, max'])
  return parts
}
