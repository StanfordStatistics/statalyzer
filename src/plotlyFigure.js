import { axesOf } from './axes.js'
import { facetsOf, previewSource } from './facets.js'
import { facetPlotData } from './plotData.js'
import { leftOutTraces, marginalTraces, panelTraces } from './plotlyTraces.js'
import { color, escapeText } from './plotlyTheme.js'

const ink = '#2a3f5f'
const plotBackground = '#e5ecf6'
const font = '"Open Sans", verdana, arial, sans-serif'

// Explicit ranges keep the scales and point packing identical in every panel.
function range(domain, labels, reverse, baseline) {
  if (labels.length) {
    const endpoints = [-0.5, labels.length - 0.5]
    return reverse ? endpoints.reverse() : endpoints
  }
  let [lo, hi] = domain
  if (lo === hi) {
    const step = Math.abs(lo) * 0.1 || 1
    if (!baseline) lo -= step
    hi += step
  }
  const padding = (hi - lo) * 0.08
  const ends = [baseline ? 0 : lo - padding, hi + padding]
  if (!ends.every(Number.isFinite) || ends[1] <= ends[0]) throw Error('Invalid range')
  return ends
}

function shorten(s, width) {
  const n = Math.max(2, Math.floor(width / 6.5))
  const text = String(s)
  return escapeText(text.length > n ? text.slice(0, n - 1) + '…' : text)
}

function axis({
  domain,
  anchor,
  labels,
  range,
  pixels,
  vertical,
  show,
  count,
  compact,
  title,
  labelSpace,
}) {
  const axis = {
    type: 'linear',
    range,
    ...(anchor && { domain, anchor }),
    gridcolor: 'white',
    zerolinecolor: 'white',
    fixedrange: true,
    automargin: false,
  }
  if (title) axis.title = { text: escapeText(title), standoff: 10 }
  if (!show) axis.showticklabels = false
  if (compact) axis.tickfont = { size: 10 }
  if (labels.length) {
    axis.showgrid = false
    axis.zeroline = false
    const step = pixels / labels.length
    const skip = Math.max(1, Math.ceil((vertical ? 13 : 26) / step))
    axis.tickmode = 'array'
    axis.tickvals = labels.map((_, i) => i).filter((i) => i % skip === 0)
    axis.ticktext = axis.tickvals.map((i) => shorten(labels[i], vertical ? labelSpace : step * skip - 3))
    axis.tickangle = 0
  } else {
    const ticks = Math.max(2, Math.min(10, Math.round(pixels / (vertical ? 33 : 65))))
    if (count && range[1] < ticks) axis.dtick = 1
    else axis.nticks = ticks
  }
  return axis
}

// Plotly numbers its subplot axes x, x2, x3, ... . Remap both data and
// domain references, including guides and labels drawn by the statistics tools.
function addPanel(figure, panel, suffix, multiple) {
  const ref = (s, axis) =>
    s === 'paper' ? s : axis + suffix + (s?.endsWith(' domain') ? ' domain' : '')
  for (const trace of panel.data) {
    figure.data.push(multiple ? { ...trace, xaxis: 'x' + suffix, yaxis: 'y' + suffix } : trace)
  }
  for (const key of ['annotations', 'shapes']) {
    for (const item of panel[key] ?? []) {
      figure.layout[key].push({
        ...item,
        xref: ref(item.xref, 'x'),
        yref: ref(item.yref, 'y'),
      })
    }
  }
}

function caption(text, x, y, extra = {}) {
  return {
    text,
    xref: 'paper',
    yref: 'paper',
    x,
    y,
    showarrow: false,
    xanchor: 'center',
    yanchor: 'middle',
    ...extra,
  }
}

function mappings(a, d) {
  const { c, data } = a
  const roles = { ...axesOf(c) }
  if (d.reference == null) {
    Object.assign(roles, facetsOf(c))
    for (const role of Object.keys(d.scales)) roles[role] = c[role]
  }
  return Object.fromEntries(
    Object.entries(roles)
      .filter(([, v]) => v >= 0)
      .map(([key, v]) => [key, data.columns[v].name]),
  )
}

// A marginal uses the main panel's measurement axis and a small independent
// perpendicular axis. The box and SD bar never occupy a count or data position.
function marginalSize(layers, available) {
  if (!layers) return 0
  const perGroup = layers.meanSd && layers.fiveNumber ? 48 : 30
  return Math.min(available * 0.29, perGroup * layers.groups.length + 5)
}

function marginal(figure, a, d, axis, suffix, id, domain, pixels) {
  const other = axis === 'x' ? 'y' : 'x'
  const groups = d.marginals[axis].groups.length
  figure.layout[other + 'axis' + id] = {
    anchor: axis + suffix,
    type: 'linear',
    range: [-0.5, groups - 0.5],
    domain,
    visible: false,
    fixedrange: true,
  }
  for (const trace of marginalTraces(a, d, axis, pixels)) {
    figure.data.push({ ...trace, [axis + 'axis']: axis + suffix, [other + 'axis']: other + id })
  }
}

export function plotlyFigure({ a, d, width, height, gridState, guide, focusRow, scales = d.scales }) {
  const { active, preview, grid, facets, next, cols, rows } = gridState
  const compact = active || !!preview
  const nc = preview?.cols ?? cols.length
  const nr = preview?.rows ?? rows.length
  const multi = nc * nr > 1
  const col = active && !preview && facets.col >= 0
  const row = active && !preview && facets.row >= 0
  const xLabels = d.horizontal ? [] : d.labels
  const yLabels = d.horizontal ? d.labels : d.rowLabels
  const labelSpace = yLabels.length
    ? Math.min(width * 0.21, 8 + Math.max(...yLabels.map((s) => String(s).length)) * 7)
    : 38
  const margin = preview
    ? { l: 38, r: 38, b: 38, t: 38 }
    : {
        l: Math.ceil((d.yName ? 34 : 4) + labelSpace),
        r: row ? 58 : 15,
        b: d.xName ? 55 : 26,
        t: col ? 57 : 10,
      }
  const w = Math.max(width - margin.l - margin.r, 1)
  const h = Math.max(height - margin.t - margin.b, 1)
  const gapX = Math.min(preview ? 5 : 15, (w / nc) * 0.16)
  const gapY = Math.min(preview ? 5 : 13, (h / nr) * 0.16)
  const cellWidth = (w - (nc - 1) * gapX) / nc
  const cellHeight = (h - (nr - 1) * gapY) / nr
  const topSize = marginalSize(d.marginals?.x, cellHeight)
  const rightSize = marginalSize(d.marginals?.y, cellWidth)
  const panelWidth = cellWidth - rightSize
  const panelHeight = cellHeight - topSize
  const baseline = !!(d.bins || d.marks.length)
  const count = baseline && d.type !== 'Relative frequency'
  // A percentage in a subset can exceed the maximum in the pooled sample.
  const percentages = compact && d.type === 'Relative frequency'
  const xRange = range(
    percentages && d.horizontal ? [0, 100] : d.xDomain,
    xLabels,
    false,
    baseline && d.horizontal,
  )
  const yRange = range(
    percentages && !d.horizontal ? [0, 100] : d.yDomain,
    yLabels,
    true,
    baseline && !d.horizontal,
  )
  // Leave a strip for the statistic caption without covering the whiskers.
  if (d.type === 'Box plot' && !compact && ['mean', 'median'].includes(guide)) {
    if (d.horizontal && cellWidth >= 310) xRange[0] -= ((xRange[1] - xRange[0]) * 85) / (cellWidth - 85)
    else if (!d.horizontal) yRange[1] += ((yRange[1] - yRange[0]) * 16) / Math.max(80, cellHeight - 16)
  }
  const layout = {
    width,
    height,
    margin,
    plot_bgcolor: plotBackground,
    paper_bgcolor: 'white',
    font: { family: font, size: 12, color: ink },
    showlegend: false,
    ...((d.marks.length || d.histograms) && { barmode: 'overlay' }),
    ...(d.barGroups &&
      d.barCategory.column !== a.c.color && {
        barmode: 'group',
        bargap: 0.2,
        bargroupgap: 0.06,
      }),
    annotations: [],
    shapes: [],
  }
  const figure = {
    title: d.type,
    mappings: mappings(a, d),
    data: [],
    layout,
    config: { displayModeBar: false, displaylogo: false },
  }

  const annotations = layout.annotations
  // A single plot uses ordinary Plotly axis titles. A grid has one shared
  // title per edge, outside the labels for the individual levels.
  if (compact && !preview) {
    const names = figure.mappings
    if (d.xName)
      annotations.push(caption(shorten(d.xName, w), 0.5, 0, { name: 'x', yshift: 15 - margin.b }))
    if (d.yName)
      annotations.push(
        caption(shorten(d.yName, h), 0, 0.5, { name: 'y', textangle: -90, xshift: 15 - margin.l }),
      )
    if (col)
      annotations.push(caption(shorten(names.col, w), 0.5, 1, { name: 'col', yshift: margin.t - 15 }))
    if (row)
      annotations.push(
        caption(shorten(names.row, h), 1, 0.5, { name: 'row', textangle: 90, xshift: margin.r - 15 }),
      )
  }
  for (let r = 0; r < nr; r++) {
    for (let c = 0; c < nc; c++) {
      const suffix = r || c ? String(r * nc + c + 1) : ''
      const left = (c * (cellWidth + gapX)) / w
      const top = 1 - (r * (cellHeight + gapY)) / h
      const right = Math.min(1, left + cellWidth / w)
      const bottom = Math.max(0, top - cellHeight / h)
      const centerX = (left + right) / 2,
        centerY = (top + bottom) / 2
      if (col && !r)
        annotations.push(
          caption(shorten(grid.cols[cols.start + c], cellWidth), centerX, 1, { yshift: 13 }),
        )
      if (row && !c)
        annotations.push(
          caption(shorten(grid.rows[rows.start + r], cellHeight), 1, centerY, {
            xshift: 14,
            textangle: 90,
          }),
        )

      const source = preview ? previewSource(facets, next, r, c, rows.length, cols.length) : [r, c]
      const positions =
        source && grid.cells?.get((rows.start + source[0]) * cols.total + cols.start + source[1])
      const empty = !source || (grid.cells && !positions)
      const x = {
        domain: [left, right - rightSize / w],
        anchor: (multi || d.marginals) && 'y' + suffix,
        count: count && d.horizontal,
        labels: xLabels,
        range: xRange,
        pixels: panelWidth,
        show: !preview && r === nr - 1,
        compact,
        title: !compact && d.xName,
      }
      const y = {
        domain: [bottom, top - topSize / h],
        anchor: (multi || d.marginals) && 'x' + suffix,
        count: count && !d.horizontal,
        labels: yLabels,
        range: yRange,
        pixels: panelHeight,
        show: !preview && !c,
        compact,
        title: !compact && d.yName,
        vertical: true,
        labelSpace,
      }
      layout['xaxis' + suffix] = axis(x)
      layout['yaxis' + suffix] = axis(y)
      if (empty) {
        layout.shapes.push({
          type: 'rect',
          xref: 'paper',
          yref: 'paper',
          x0: left,
          x1: right,
          y0: bottom,
          y1: top,
          fillcolor: preview ? '#e1e3e9' : '#f1f3f7',
          line: { width: 0 },
        })
        if (!preview) annotations.push(caption('No data', centerX, centerY))
        // Include the axes even if the first panel on this page is empty.
        addPanel(
          figure,
          { data: [{ type: 'scatter', x: [null], y: [null], hoverinfo: 'skip' }] },
          suffix,
          multi,
        )
        continue
      }
      const local = positions ? facetPlotData(a, d, positions) : d
      const panel = panelTraces({
        a,
        d: local,
        width: panelWidth,
        height: panelHeight,
        xRange,
        yRange,
        scales,
        guide,
        focusRow,
        compact,
      })
      if (d.leftOut) {
        const here = (i) =>
          (!col || String(a.data.rows[i][facets.col]) === grid.cols[cols.start + c]) &&
          (!row || String(a.data.rows[i][facets.row]) === grid.rows[rows.start + r])
        const marks = leftOutTraces(d, { here, xRange, focusRow })
        panel.data.push(...marks.data)
        panel.shapes.unshift(...marks.shapes)
      }
      addPanel(figure, panel, suffix, multi)
      const id = nc * nr + r * nc + c + 1
      if (local.marginals?.x) {
        const size = Math.max(topSize * 0.85, topSize - 5)
        marginal(figure, a, local, 'x', suffix, id, [top - size / h, top], size)
      }
      if (local.marginals?.y) {
        const size = Math.max(rightSize * 0.85, rightSize - 5)
        marginal(figure, a, local, 'y', suffix, id, [right - size / w, right], size)
      }
    }
  }
  if (!annotations.length) delete layout.annotations
  if (!layout.shapes.length) delete layout.shapes
  return figure
}

// The app provides interactive legend keys above the canvas. Give portable
// figures the same keys in a top margin, retaining the original plot area.
export function standaloneFigure(figure, d) {
  // A saved plot has no worksheet to open when a mean marker is clicked.
  if (figure.data.some((trace) => trace.meta?.estimate)) {
    const data = figure.data.map((trace) => {
      if (!trace.meta?.estimate) return trace
      const { meta, ...portable } = trace
      return portable
    })
    figure = { ...figure, data }
  }
  const { layout } = figure
  const keys = []
  const symbols = {
    circle: '●',
    square: '■',
    triangle: '▲',
    'triangle-down': '▼',
    diamond: '◆',
    plus: '✚',
    cross: '✖',
  }
  function add(name, entries, role) {
    keys.push({ label: name, heading: true })
    for (const { label, value } of entries) {
      keys.push({
        label,
        icon: role === 'shape' ? symbols[value] : '●',
        color: role === 'color' ? value : ink,
        size: role === 'size' ? Math.round(9 * value) : 12,
      })
    }
  }
  if (d.reference == null) {
    for (const [role, scale] of Object.entries(d.scales))
      add(role[0].toUpperCase() + role.slice(1) + ' · ' + scale.name, scale.entries, role)
    if (!d.scatter && d.legend.length)
      add(
        figure.mappings.y,
        d.legend.map((label, i) => ({ label, value: color(i) })),
        'color',
      )
  }
  if (!keys.length) return figure
  const available = layout.width - 8
  const legend = []
  let x = 4,
    y = 13
  for (const k of keys) {
    const size = Math.min(available, String(k.label).length * 7 + (k.heading ? 18 : 35))
    if (x + size > available && x > 4) {
      x = 4
      y += 23
    }
    const text = shorten(k.label, available - 35)
    legend.push(
      caption(
        k.heading
          ? '<b>' + text + '</b>'
          : '<span style="color:' +
              k.color +
              ';font-size:' +
              k.size +
              'px">' +
              k.icon +
              '</span> ' +
              text,
        0,
        1,
        {
          xanchor: 'left',
          xshift: x - layout.margin.l,
          yshift: layout.margin.t - y,
        },
      ),
    )
    x += size
  }
  const space = y + 13
  // The first row is at the top of the added space.
  for (const entry of legend) entry.yshift += space
  return {
    ...figure,
    layout: {
      ...layout,
      margin: { ...layout.margin, t: layout.margin.t + space },
      height: layout.height + space,
      annotations: [...legend, ...(layout.annotations ?? [])],
    },
  }
}
