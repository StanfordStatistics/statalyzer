import { axesOf } from './axes.js'
import { missingLabel } from './facets.js'

// The short scripts usually calculate summaries directly from plot-data.csv.
// Use explicit values if the plotted rows are insufficient, or when a tied
// IQR would make ggplot2's infinite fence multiply zero by infinity.
function summaryRecipe(recipe, a, d, field) {
  const numericFacet = [recipe.row, recipe.col].some((name) => name && !recipe.groups?.includes(name))
  function layer(axis, layers, marginal) {
    const { meanSd, fiveNumber } = layers
    const other = axis === 'x' ? 'y' : 'x'
    const by = !marginal && recipe[other]
    const spec = { axis, meanSd, fiveNumber, marginal, by }
    if (marginal) {
      const domain = d[other + 'Domain']
      if (domain) {
        const [lo, hi] = domain
        const gap = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.12
        spec.step = +gap.toPrecision(4)
        spec.edge = +(hi + gap).toPrecision(12)
      }
    }
    const unpaired = marginal && layers.groups.some((g) => g.stats.n !== (g.entry?.analysis ?? a).r.n)
    const samples = marginal ? layers.groups : d.samples
    const tied = fiveNumber && samples.some((g) => (g.stats ?? g).iqr === 0)
    if (numericFacet || unpaired || tied) {
      const values = new Map()
      for (const group of samples) {
        for (const p of marginal ? (group.entry?.analysis ?? a).points : group.rows) {
          values.set(p.i, group.stats ?? group)
        }
      }
      spec.fields = {}
      const names = [
        ...(meanSd ? ['mean', 'sd'] : []),
        ...(fiveNumber ? ['min', 'q1', 'median', 'q3', 'max'] : []),
      ]
      for (const key of names) {
        spec.fields[key] = field(key + ' of ' + recipe[axis], false, (p) => values.get(p.i)?.[key])
      }
    }
    recipe.summaries ??= []
    recipe.summaries.push(spec)
  }
  if (d.inline) layer(d.horizontal ? 'x' : 'y', d.inline, false)
  for (const [axis, layers] of Object.entries(d.marginals ?? {})) layer(axis, layers, true)
}

// Use the observations that fed the current plot, before Plotly turns them
// into traces, bin counts, jittered coordinates, or hover labels.
function pagePositions(a, d, state) {
  const { active, grid, cols, rows } = state
  let positions
  if (!active) {
    positions = a.points.map((_, i) => i)
  } else {
    positions = []
    for (let r = rows.start; r < rows.start + rows.length; r++) {
      for (let c = cols.start; c < cols.start + cols.length; c++) {
        const cell = grid.cells.get(r * cols.total + c)
        if (cell) for (const position of cell) positions.push(position)
      }
    }
  }
  if (!d.truncated) return positions
  const primary = new Set(d.labels)
  const secondary = new Set(d.cells ? d.rowLabels : d.legend)
  return positions.filter((i) => {
    if (d.barGroups) return primary.has(d.barCategory.read(a.points[i]))
    const { x, y } = a.points[i]
    if (!primary.has(a.groups.length ? x : y)) return false
    return !secondary.size || a.r.success != null || secondary.has(y)
  })
}

export function plotRecipe(a, d, gridState, guide) {
  const { c, data, strata } = a
  const entry = (p) => strata.entries[strata.byRow.get(p.i)]
  const { type, horizontal, reference } = d
  const axes = axesOf(c)
  const paired = type === 'Paired values'
  const stacked = !!d.marks.length && !d.barGroups && a.groups.length > 0
  const recipe = {
    type,
    horizontal,
    stacked,
    bins: d.bins?.length,
    guide: typeof guide === 'string' ? guide : null,
    line: type === 'Scatterplot' && c.line && !!a.fit,
    reference,
  }

  // Only mapped columns belong in a downloadable file. Assign distinct names
  // when a derived quantity and a source column happen to have the same name.
  const fields = []
  // ggplot2 reserves .data for referring to arbitrary columns by name.
  const used = new Set(['.data'])
  function field(label, category, read) {
    const base = /^[=+@＝＋－＠\t\r\n-]/.test(label) ? 'Column ' + label : label
    let name = base
    for (let i = 2; used.has(name); i++) name = base + ' (' + i + ')'
    used.add(name)
    fields.push({ name, category, read })
    return name
  }

  const sources = new Map()
  function column(index) {
    if (index == null || index < 0) return
    if (!sources.has(index)) {
      const { name, type } = data.columns[index]
      const categorical = type === 'category'
      const isFacet =
        gridState.active && (index === gridState.facets.col || index === gridState.facets.row)
      const key = strata?.columns.indexOf(index) ?? -1
      const fallback =
        key < 0 && (categorical || isFacet)
          ? missingLabel(new Set(a.points.map((p) => data.rows[p.i][index])))
          : null
      sources.set(
        index,
        field(name, categorical, (p) =>
          key >= 0 ? entry(p).values[key] : (data.rows[p.i][index] ?? fallback),
        ),
      )
    }
    return sources.get(index)
  }

  if (reference != null) {
    recipe.x = field(d.xName, false, (value) => value)
  } else if (paired) {
    recipe.pair = field('Pair', true, (p) => p.i + 1)
    recipe.x = field('Measurement', true, (_, i, j) => (j === 0 ? a.yName : a.xName))
    recipe.y = field('Value', false, (p, i, j) => (j === 0 ? p.y : p.x))
  } else if (type === 'Differences') {
    recipe.x = field(d.xName, false, (p) => p.y - p.x)
  } else if (type === 'Residual plot' || type === 'Fitted vs. observed') {
    recipe.x = field(d.xName, false, (_, i) => d.x[i])
    recipe.y = type === 'Residual plot' ? field(d.yName, false, (_, i) => d.y[i]) : column(c.y)
  } else if (c.wide) {
    recipe.x = field(a.xName, true, (p) => p.x)
    recipe.y = field(a.yName, false, (p) => p.y)
  } else if (d.barGroups) {
    const { column: index, name, read } = d.barCategory
    recipe[horizontal ? 'y' : 'x'] = index == null ? field(name, true, read) : column(index)
  } else if (stacked) {
    recipe.x = column(axes.x)
    recipe.color =
      a.r.success == null
        ? column(axes.y)
        : field(a.yName, true, (p) => (p.y === a.r.success ? p.y : 'All other outcomes'))
  } else {
    recipe.x = column(axes.x)
    recipe.y = column(axes.y)
  }

  if (reference == null) {
    if (d.histograms || d.barGroups) {
      const scale = d.scales.color
      if (scale.overflow) {
        // Preserve the full grouping column for statistical layers and use
        // the displayed legend categories for the actual bars.
        const labels = new Map(scale.entries.map(({ label, value }) => [value, label]))
        recipe.color = field(scale.name + ' (color)', true, (p) => labels.get(scale.get(p.i)))
      } else recipe.color = column(c.color)
    }
    if (gridState.active) {
      recipe.col = column(gridState.facets.col)
      recipe.row = column(gridState.facets.row)
    }
    if (d.scatter || paired || type === 'Dot plot' || type === 'Box plot') {
      recipe.color = column(c.color)
      recipe.shape = column(c.shape)
      if (d.scales.size) {
        // Plotly Express requires finite, nonnegative marker areas. Use the
        // app's area scale when raw values would hide rows or raise an error.
        const needsArea = a.points.some((p) => !(data.rows[p.i][c.size] > 0))
        recipe.size = needsArea
          ? field(data.columns[c.size].name + ' (area)', false, (p) => d.scales.size.get(p.i) ** 2)
          : column(c.size)
      }
    }
  }

  const rows = []
  if (reference != null) {
    for (const value of a.r.simulated) rows.push([value])
  } else {
    const positions = pagePositions(a, d, gridState)
    if (strata) {
      // Keep each key exactly once, even on plots without individual point marks.
      recipe.groups = strata.columns.map(column)
      if (!recipe.color && strata.columns.includes(c.color)) recipe.color = column(c.color)
      if (strata.columns.includes(c.shape)) recipe.shape = column(c.shape)
      const numericFacet = [recipe.row, recipe.col].some((key) => key && !recipe.groups.includes(key))
      if (type === 'Scatterplot' && c.line) {
        const visible = [...new Set(positions.map((i) => entry(a.points[i]).analysis))]
        const fitted = new Set(
          visible.filter(
            ({ fit, error }) => !error && Number.isFinite(fit?.slope) && Number.isFinite(fit?.intercept),
          ),
        )
        recipe.line = fitted.size > 0
        // A numeric facet can show only some rows of a fit. Also, a plotting
        // library may fit groups the chosen statistical procedure rejected.
        // In those cases, export the actual estimates and leave failed fits blank.
        if (
          recipe.line &&
          (numericFacet || visible.some((b) => !fitted.has(b) && b.points?.length !== 1))
        ) {
          recipe.line = false
          const estimate = (key) => (p) => {
            const { analysis } = entry(p)
            return fitted.has(analysis) ? analysis.fit[key] : null
          }
          recipe.slope = field('Slope', false, estimate('slope'))
          recipe.intercept = field('Intercept', false, estimate('intercept'))
        }
      }
      if (type === 'Scatterplot' || type === 'Histogram') {
        recipe.guides = []
        function mark(axis, measure, source) {
          const name = numericFacet
            ? field(
                measure + ' of ' + recipe[axis],
                false,
                (p) => entry(p).analysis.r?.[source]?.[measure],
              )
            : recipe[axis]
          recipe.guides.push({ axis, measure, name })
        }
        if (type === 'Scatterplot') {
          if (guide === 'meanX' || guide === 'center') mark('x', 'mean', 'xStats')
          if (guide === 'meanY' || guide === 'center') mark('y', 'mean', 'stats')
        } else if (guide === 'mean' || guide === 'median') mark(recipe.x ? 'x' : 'y', guide, 'stats')
      }
    }
    summaryRecipe(recipe, a, d, field)
    for (const i of positions) {
      const p = a.points[i]
      rows.push(fields.map((f) => f.read(p, i, 0)))
      if (paired) rows.push(fields.map((f) => f.read(p, i, 1)))
    }
  }
  recipe.categories = fields.filter((f) => f.category).map((f) => f.name)
  recipe.frame = { columns: fields.map(({ name }) => ({ name })), rows }
  return recipe
}
