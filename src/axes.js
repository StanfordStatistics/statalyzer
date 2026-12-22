import { setup } from './analysis.js'
import { channels, encodingError } from './encodings.js'
import { facetsOf } from './facets.js'

// Older plot configurations only have role indices.
export const axesOf = (c) => c.axes ?? (c.x < 0 ? { x: c.y, y: -1 } : { x: c.x, y: c.y })
const assigned = (i) => Number.isInteger(i) && i >= 0

export function hasAxis(c) {
  const { x, y } = axesOf(c)
  return assigned(x) || assigned(y)
}

export function visualRoles(data, c) {
  return Object.fromEntries(
    channels.map((role) => {
      const i = c[role]
      return [role, assigned(i) && !encodingError(data, role, i) ? i : -1]
    }),
  )
}

export function place(axes, role, i) {
  const other = role === 'x' ? 'y' : 'x'
  return i >= 0 && i === axes[other] ? { x: axes.y, y: axes.x } : { ...axes, [role]: i }
}

// Physical axes and statistical roles need not agree. In a horizontal dot plot,
// X holds the measurement even though the estimation code calls it y.
export function mapping(data, axes) {
  const { x, y } = axes
  const number = (i) => data.columns[i]?.type === 'number'
  if (x < 0 && y < 0) return { method: 'explore', x: -1, y: -1, plot: '' }
  if (x < 0 || y < 0)
    return {
      method: 'explore',
      x: -1,
      y: Math.max(x, y),
      plot: number(Math.max(x, y)) ? 'Histogram' : 'Bar chart',
    }
  if (number(x) && number(y)) return { method: 'scatter', x, y, plot: 'Scatterplot' }
  if (!number(x) && !number(y)) return { method: 'counts', x, y, plot: 'Heatmap' }
  return { method: 'grouped', x: number(x) ? y : x, y: number(x) ? x : y, plot: 'Dot plot' }
}
export function plotFor(data, axes, prev = {}) {
  const { method, x, y } = mapping(data, axes)
  // Clearing the last axis also removes every assignment that depends on a plot.
  const view = hasAxis(axes) ? prev : {}
  return {
    ...setup(data, method, prev),
    ...visualRoles(data, view),
    // Retain worksheet-wide and explicitly named column summaries when the plot changes.
    ...(prev.individual?.keys.length &&
      prev.individual.scope !== 'axes' && { individual: prev.individual }),
    x,
    y,
    axes,
    facets: facetsOf(view),
    test: false,
  }
}

// The table has already changed type. Recompute statistical roles only when
// the changed column is an input, leaving display-only facet assignments intact.
export function retypePlot(data, c, i) {
  const axes = axesOf(c)
  if (i === axes.x || i === axes.y || c.extras?.includes(i)) return plotFor(data, axes, c)
  function refresh(plot) {
    if (!plot) return plot
    const roles = visualRoles(data, plot)
    return channels.some((role) => (plot[role] ?? -1) !== roles[role]) ? { ...plot, ...roles } : plot
  }
  const next = refresh(c)
  const exploration = refresh(c.exploration)
  return exploration === c.exploration ? next : { ...next, exploration }
}

function studyPlot(method, plot, facets, roles) {
  if (method.startsWith('bootstrap') || method === 'permutation') {
    // Simulated statistics do not belong to individual source rows. Keep the
    // existing view of those rows whenever facets or point mappings are active.
    if (facets.row < 0 && facets.col < 0 && !Object.values(roles).some(assigned)) return ''
    const supported = method === 'bootstrap' ? ['Histogram', 'Dot plot'] : ['Dot plot']
    return supported.includes(plot) ? plot : supported[0]
  }
  return ['Histogram', 'Dot plot', 'Bar chart', 'Relative frequency', 'Heatmap'].includes(plot)
    ? plot
    : ''
}

// Never let an automatic recommendation substitute another data column.
// In particular a three-level group needs a deliberate choice of two levels.
export function studyFor(data, prev, method) {
  const axes = axesOf(prev)
  const view = hasAxis(axes) ? prev : {}
  const facets = facetsOf(view)
  const roles = visualRoles(data, view)
  const base = mapping(data, axes)
  const { x, y } = base
  const wide = method === 'twoT' && base.method === 'scatter'
  const sameTarget = [
    ['oneT', 'oneZ', 'bootstrap'],
    ['oneProp', 'binomial'],
    ['twoT', 'bootstrapDiff', 'permutation'],
  ].some((family) => family.includes(prev.method) && family.includes(method))
  const test =
    ['chiSquare', 'gof', 'anova', 'permutation'].includes(method) ||
    (sameTarget && !!prev.test && !method.startsWith('bootstrap') && prev.method !== 'permutation')
  return {
    ...setup(data, method, { ...prev, x, y, keepRoles: true }),
    ...(method === 'correlation' && { line: prev.line === true }),
    axes,
    facets,
    x,
    y,
    wide,
    test,
    ...roles,
    success: prev.success,
    pair: prev.pair,
    reverse: prev.reverse,
    bins: prev.bins,
    plot: studyPlot(method, prev.plot, facets, roles),
    ...(sameTarget && {
      nullValue: method === 'permutation' ? 0 : prev.nullValue,
      alternative: test ? prev.alternative : 'two-sided',
    }),
  }
}

// Keep the controls for source columns separate from calculated axis titles.
// Use physical positions so rotating a plot also rotates the controls.
export function plotLabels(c, d) {
  const axes = axesOf(c)
  const edges = {}
  const sources = {}
  const simulated = d?.reference != null
  const derived = d && (c.wide || ['Differences', 'Paired values', 'Residual plot'].includes(d.type))
  const stacked = d?.marks?.length && assigned(axes.x) && assigned(axes.y)
  for (const [role, index] of Object.entries({ ...axes, ...facetsOf(c) })) {
    if (!assigned(index)) continue
    const input =
      simulated ||
      (role === 'x' && (derived || d?.type === 'Fitted vs. observed')) ||
      (role === 'y' && (derived || stacked))
    if (input) sources[role] = index
    else edges[role] = index
  }
  return { edges, sources }
}
