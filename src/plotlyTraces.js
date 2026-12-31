import { fmt } from './analysis.js'
import { axesOf } from './axes.js'
import { heatmapDots } from './aggregateDots.js'
import { criticalValue } from './distributions.js'
import { color, escapeText } from './plotlyTheme.js'

const ink = '#2a3f5f'
const symbols = { triangle: 'triangle-up', plus: 'cross', cross: 'x' }
const dashes = {
  circle: 'solid',
  square: 'dash',
  triangle: 'dot',
  diamond: 'dashdot',
  plus: 'longdash',
  cross: 'longdashdot',
  'triangle-down': '2px,2px,6px,2px,6px,2px',
}
const flip = (horizontal, x, y) => (horizontal ? { x: y, y: x } : { x, y })
const uniform = (xs) => (xs.every((x) => x === xs[0]) ? xs[0] : xs)
const safe = (value) => escapeText(String(value)).replaceAll('%{', '&#37;{')
const textHover = '%{text}<extra></extra>'
const line = (x0, y0, x1, y1, dash = 'dash', stroke = ink) => ({
  type: 'line',
  x0,
  y0,
  x1,
  y1,
  line: { color: stroke, width: 2, dash },
})

function groupStyle({ a, d }, { entry, row }) {
  if (!entry) return {}
  const { columns } = a.strata
  const shape = d.scales.shape?.get(row)
  return {
    stroke: columns.includes(a.c.color) ? d.scales.color?.get(row) : undefined,
    symbol: symbols[shape] ?? shape,
    dash: dashes[shape],
    name: entry.values.map(safe).join(' · '),
  }
}

// A point symbol directly on each line connects the dash pattern to the
// shape legend. Keep the hover separate from clickable observation markers.
function groupMarker(data, style, x, y, text) {
  if (!style.symbol) return
  data.push({
    type: 'scatter',
    mode: 'markers',
    x: [x],
    y: [y],
    marker: {
      symbol: style.symbol,
      color: style.stroke ?? ink,
      size: 10,
      line: { color: 'white', width: 1 },
    },
    hovertemplate: style.name + '<br>' + text + '<extra></extra>',
  })
}

function statisticLine(panel, style, horizontal, value, text) {
  const [lo, hi] = horizontal ? panel.xRange : panel.yRange
  const dash = style.dash === 'solid' ? '3px,3px' : style.dash
  panel.shapes.push(
    horizontal
      ? line(lo, value, hi, value, dash, style.stroke)
      : line(value, lo, value, hi, dash, style.stroke),
  )
  const { x, y } = flip(horizontal, value, hi - 0.04 * (hi - lo))
  groupMarker(panel.data, style, x, y, text)
}

function outline(x0, y0, x1, y1, selected, event) {
  return {
    type: 'rect',
    x0,
    y0,
    x1,
    y1,
    line: { color: ink, width: selected ? 3 : 2, dash: event && !selected ? 'dash' : 'solid' },
  }
}

// Put a statistic's label on the side that still has room in the panel.
function label({ width, height, xRange, yRange, d }, x, y, text) {
  const px = ((x - xRange[0]) / (xRange[1] - xRange[0])) * width
  const py = ((y - yRange[0]) / (yRange[1] - yRange[0])) * height
  const half = text.length * 3.4 + 3
  const base = {
    x,
    y,
    text,
    showarrow: false,
    font: { size: 11, color: ink },
    bgcolor: 'rgba(255,255,255,0.88)',
    borderpad: 2,
  }
  if (d.horizontal) {
    const right = px < width / 2
    return { ...base, xanchor: right ? 'left' : 'right', xshift: right ? 5 : -5 }
  }
  return {
    ...base,
    xanchor: px < half ? 'left' : width - px < half ? 'right' : 'center',
    yanchor: height - py < 24 ? 'top' : 'bottom',
    yshift: height - py < 24 ? -5 : 5,
  }
}

// Keep source row indices separate from the displayed coordinates. A row can
// contribute two endpoints, a jittered point, or a symbol in a heatmap cell.
function observationLayer({ a, d, scales, width, compact, focusRow, data }) {
  const stride = Math.ceil(d.points.length / 5000)
  const points = []
  const selected = []
  const sampled = (p, i) => i % stride === 0 || p.i === focusRow
  function add(p, x, y, group, radius) {
    const size = compact ? Math.min(radius, width > 300 ? 4 : 3.3) : radius
    const shape = scales.shape?.get(p.i) ?? 'circle'
    const target = p.i === focusRow ? selected : points
    target.push({
      x,
      y,
      p,
      size: +(2 * size * (scales.size?.get(p.i) ?? 1)).toFixed(3),
      color: scales.color?.get(p.i) ?? color(group),
      symbol: symbols[shape] ?? shape,
    })
  }
  const encoded = new Set(Object.values(scales).map(({ name }) => name))
  const channels = [...encoded]
    .filter((name) => name !== d.xName && name !== d.yName)
    .map((name) => [name, a.data.columns.findIndex((col) => col.name === name)])
  const display = (v) => safe(typeof v === 'number' ? fmt(v, 4) : (v ?? 'Missing'))
  function hover({ p }) {
    const parts = ['Row ' + (p.i + 1)]
    if (!d.scatter) {
      if (a.xName) parts.push(safe(a.xName) + '  ' + display(p.x))
      parts.push(safe(a.yName) + '  ' + display(p.y))
      if (d.type === 'Paired values' || d.type === 'Differences')
        parts.push('Difference  ' + display(p.y - p.x))
    }
    for (const [name, i] of channels) parts.push(safe(name) + '  ' + display(a.data.rows[p.i][i]))
    return parts.join('<br>')
  }
  function draw() {
    for (const marks of [points, selected]) {
      if (!marks.length) continue
      const focused = marks === selected
      data.push({
        type: 'scatter',
        mode: 'markers',
        x: marks.map((m) => m.x),
        y: marks.map((m) => m.y),
        customdata: marks.map((m) => m.p.i),
        marker: {
          color: uniform(marks.map((m) => m.color)),
          size: uniform(marks.map((m) => m.size + (focused ? 5 : 0))),
          ...(scales.shape && { symbol: uniform(marks.map((m) => m.symbol)) }),
          opacity: focused ? 1 : 0.85,
          line: focused ? { color: ink, width: 2.5 } : { color: 'white', width: 0.6 },
        },
        text: marks.map(hover),
        hovertemplate: d.scatter
          ? safe(d.xName) + '  %{x}<br>' + safe(d.yName) + '  %{y}<br>' + textHover
          : textHover,
      })
    }
  }
  return { add, sampled, draw }
}

function scatterGuides(panel, series) {
  const { a, data, shapes, guide, xRange } = panel
  const { fit, center, predictorStats } = series
  const { c } = a
  const style = groupStyle(panel, series)
  if (c.line && fit) {
    const [lo, hi] = series.domain ?? xRange
    const predict = (x) => fit.intercept + fit.slope * x
    if (c.band && fit.df > 0 && Number.isFinite(fit.residualSE) && predictorStats?.sd > 0) {
      const { n, mean, sd } = predictorStats
      const k = criticalValue((1 - c.confidence) / 2, fit.df) * fit.residualSE
      const margin = (x) => k * Math.sqrt(1 / n + (x - mean) ** 2 / ((n - 1) * sd ** 2))
      const xs = Array.from({ length: 61 }, (_, i) => lo + ((hi - lo) * i) / 60)
      const back = xs.slice().reverse()
      data.push({
        type: 'scatter',
        mode: 'lines',
        x: [...xs, ...back],
        y: [...xs.map((x) => predict(x) + margin(x)), ...back.map((x) => predict(x) - margin(x))],
        fill: 'toself',
        fillcolor: style.stroke ?? color(0),
        opacity: 0.2,
        line: { width: 0 },
        hoverinfo: 'skip',
      })
    }
    shapes.push(line(lo, predict(lo), hi, predict(hi), style.dash ?? 'solid', style.stroke))
    const mark = hi - 0.1 * (hi - lo)
    groupMarker(data, style, mark, predict(mark), 'Regression line')
  }
  if (!center) return
  const [x, y] = center
  if (guide === 'center' || guide === 'meanY') statisticLine(panel, style, true, y, 'Mean Y ' + fmt(y))
  if (guide === 'center' || guide === 'meanX') statisticLine(panel, style, false, x, 'Mean X ' + fmt(x))
  if (guide === 'center') {
    data.push({
      type: 'scatter',
      mode: 'markers',
      x: [x],
      y: [y],
      marker: { symbol: 'diamond', color: style.stroke ?? ink, size: 12 },
      hoverinfo: 'skip',
    })
  }
}

function scatter(panel) {
  const { a, d, shapes, xRange, dots } = panel
  const [lo, hi] = xRange
  if (d.type === 'Scatterplot' && (a.c.line || panel.guide)) {
    const series = d.series ?? [{ fit: a.fit, center: d.center, predictorStats: d.predictorStats }]
    for (const group of series) scatterGuides(panel, group)
  }
  if (d.type === 'Residual plot') shapes.push(line(lo, 0, hi, 0))
  if (d.type === 'Fitted vs. observed') shapes.push(line(lo, lo, hi, hi))
  d.points.forEach((p, i) => {
    if (dots.sampled(p, i)) dots.add(p, d.x[i], d.y[i], 0, d.points.length > 1000 ? 3 : 4.5)
  })
}

function histogram(panel) {
  const { a, d, data, shapes, annotations, measure, focus, compact, xRange, yRange } = panel
  const { horizontal, reference } = d
  function fill({ lo, hi }) {
    if (reference == null) return color(0)
    const highlight =
      a.method === 'permutation'
        ? a.c.alternative === 'less'
          ? hi <= reference
          : a.c.alternative === 'greater'
            ? lo >= reference
            : Math.abs((lo + hi) / 2) >= Math.abs(reference)
        : lo >= a.r.ci[0] && hi <= a.r.ci[1]
    return color(highlight ? 2 : 0)
  }
  // Explicit bin centers and counts preserve the worksheet's bin boundaries
  // and the simulation tail colors in both exported languages.
  for (const { bins, label, value } of d.histograms ?? [{ bins: d.bins }]) {
    data.push({
      type: 'bar',
      orientation: horizontal ? 'h' : 'v',
      ...flip(
        horizontal,
        bins.map((b) => (b.lo + b.hi) / 2),
        bins.map((b) => b.n),
      ),
      width: d.binWidth,
      ...(label != null && { name: safe(label) }),
      marker: { color: value ?? uniform(bins.map(fill)), line: { color: 'white', width: 1 } },
      opacity: d.histograms ? 0.55 : 0.95,
      text: bins.map(
        ({ lo, hi, n }) =>
          (label == null ? '' : safe(label) + '<br>') +
          fmt(lo, 4) +
          ' to ' +
          fmt(hi, 4) +
          '<br>' +
          n +
          (reference == null ? (n === 1 ? ' observation' : ' observations') : ' repetitions'),
      ),
      textposition: 'none',
      hovertemplate: textHover,
    })
    if (focus && reference == null && (!d.histograms || value === d.scales.color.get(focus.i))) {
      const v = d.type === 'Differences' ? focus.y - focus.x : focus.y
      const index = Math.min(bins.length - 1, Math.floor((v - bins[0].lo) / d.binWidth))
      const { lo, hi, n } = bins[Math.max(0, index)]
      shapes.push(horizontal ? outline(0, lo, n, hi, true) : outline(lo, 0, hi, n, true))
    }
  }
  if (reference != null) shapes.push(line(reference, yRange[0], reference, yRange[1]))
  if (!measure) return
  const series = d.series ?? [{ stats: d.stats }]
  for (const group of series) {
    const v = group.stats?.[measure]
    if (!Number.isFinite(v)) continue
    const text = (measure === 'mean' ? 'Mean ' : 'Median ') + fmt(v)
    const style = groupStyle(panel, group)
    statisticLine(panel, style, horizontal, v, text)
    if (!compact && series.length === 1) {
      annotations.push(horizontal ? label(panel, xRange[0], v, text) : label(panel, v, yRange[1], text))
    }
  }
}

function bars({ a, d, data, shapes, guide, focus, step }) {
  const width = Math.min(108 / step, 0.67)
  const { horizontal, legend } = d
  const percent = d.type === 'Relative frequency'
  for (const { label, value, marks } of d.barGroups ?? [{ marks: d.marks }]) {
    const marker = { color: value ?? uniform(marks.map((m) => color(legend.length ? m.j : m.i))) }
    if (d.barGroups && (focus || guide?.event != null)) {
      const selected = focus && d.scales.color.get(focus.i) === value && d.barCategory.read(focus)
      marker.line = {
        color: ink,
        width: marks.map((m) => (m.label === selected || m.label === guide?.event ? 2 : 0)),
      }
    }
    data.push({
      type: 'bar',
      orientation: horizontal ? 'h' : 'v',
      ...flip(
        horizontal,
        marks.map((m) => m.i),
        marks.map((m) => m.height),
      ),
      ...(d.barGroups ? { name: safe(label) } : { base: marks.map((m) => m.base), width }),
      marker,
      text: marks.map((m) =>
        [
          safe(m.label),
          ...(d.barGroups ? [safe(label)] : legend.length ? [safe(legend[m.j])] : []),
          m.n + (m.n === 1 ? ' observation' : ' observations'),
          ...(percent ? [fmt(m.height, 1) + '%'] : []),
        ].join('<br>'),
      ),
      textposition: 'none',
      hovertemplate: textHover,
    })
  }
  if (d.barGroups) return
  const { marks } = d
  for (const { i, s, label, base, height } of marks) {
    const selected =
      focus &&
      (a.groups.length
        ? focus.x === label && (s == null ? focus.y !== a.r.success : focus.y === s)
        : focus.y === label)
    const event = guide?.event != null && guide.event === (a.groups.length ? s : label)
    if (!selected && !event) continue
    const lo = i - width / 2,
      hi = i + width / 2
    shapes.push(
      horizontal
        ? outline(base, lo, base + height, hi, selected, event)
        : outline(lo, base, hi, base + height, selected, event),
    )
  }
}

function heatmap({ d, data, shapes, styled, guide, focus }) {
  const matrix = () => d.rowLabels.map(() => Array(d.labels.length))
  const z = matrix(),
    text = matrix()
  for (const { i, j, n, total } of d.cells) {
    const x = d.labels[i],
      y = d.rowLabels[j]
    z[j][i] = n
    text[j][i] =
      safe(x) +
      ' · ' +
      safe(y) +
      '<br>' +
      (total
        ? n + ' of ' + total + ' (' + fmt((100 * n) / total, 1) + '%)'
        : 'No observations in this column')
    const selected = focus && focus.x === x && focus.y === y
    const event = guide?.event === y
    if (selected || event) shapes.push(outline(i - 0.5, j - 0.5, i + 0.5, j + 0.5, selected, event))
  }
  data.push({
    type: 'heatmap',
    z,
    text,
    hovertemplate: textHover,
    zmin: 0,
    zmax: d.maxCount,
    showscale: false,
    colorscale: [
      [0, '#eef0ff'],
      [0.5, '#8991fb'],
      [1, '#3642bf'],
    ],
    xgap: 2,
    ygap: 2,
    ...(styled ? { opacity: 0.16 } : { texttemplate: '%{z}' }),
  })
}

function paired({ d, data, scales, dots, focusRow }) {
  // Use null-separated segments so the number of traces stays bounded even
  // with a continuous point color or thousands of pairs.
  const lines = new Map()
  const continuous = scales.color?.entries.some((entry) => entry.value.startsWith('rgb('))
  d.points.forEach((p, i) => {
    if (!dots.sampled(p, i)) return
    const { x, y } = p
    const group = x > y ? 0 : 2
    const selected = p.i === focusRow
    const stroke = selected ? ink : continuous ? '#8da3bd' : (scales.color?.get(p.i) ?? color(group))
    if (!lines.has(stroke)) {
      lines.set(stroke, {
        type: 'scatter',
        mode: 'lines',
        x: [],
        y: [],
        line: { color: stroke, width: selected ? 3 : 1.5 },
        opacity: selected ? 1 : 0.4,
        hoverinfo: 'skip',
      })
    }
    const trace = lines.get(stroke)
    trace.x.push(0, 1, null)
    trace.y.push(y, x, null)
    dots.add(p, 0, y, group, 3.5)
    dots.add(p, 1, x, group, 3.5)
  })
  data.push(...lines.values())
}

// Both types of display use the statistics from the same rows as the
// table. Plotly otherwise chooses its own quartiles and outlier fences.
function summaryTraces(stats, layers, style, horizontal, center, width, pixels, name, target) {
  const { min, q1, median, q3, max, mean, sd } = stats
  const { meanSd, fiveNumber } = layers
  const both = meanSd && fiveNumber
  const shift = both ? width * 0.25 : 0
  const names = [name, style.name].filter(Boolean).join(' · ')
  const heading = names ? names + '<br>' : ''
  const marks = []
  if (fiveNumber) {
    const values = [min, q1, median, q3, max]
    const details = ['Minimum', 'Q1', 'Median', 'Q3', 'Maximum']
      .map((label, i) => label + ' ' + fmt(values[i], 4))
      .join('<br>')
    marks.push({
      type: 'box',
      orientation: horizontal ? 'h' : 'v',
      [horizontal ? 'y' : 'x']: [center - shift],
      q1: [q1],
      median: [median],
      q3: [q3],
      lowerfence: [min],
      upperfence: [max],
      boxpoints: false,
      width: width * (both ? 0.36 : 0.72),
      line: { color: style.stroke ?? color(0), width: pixels < 20 ? 1.3 : 2 },
      hovertemplate: heading + details + '<extra></extra>',
    })
    if (style.symbol) {
      const { x, y } = flip(horizontal, center - shift, median)
      groupMarker(marks, style, x, y, 'Median ' + fmt(median))
    }
  }
  if (meanSd) {
    const stroke = style.stroke ?? ink
    const size = Math.min(11, Math.max(5, pixels * (both ? 0.27 : 0.5)))
    const bar =
      sd == null
        ? null
        : {
            type: 'data',
            array: [sd],
            visible: true,
            color: stroke,
            thickness: size > 7 ? 2.3 : 1.5,
            width: size * 0.63,
          }
    marks.push({
      type: 'scatter',
      mode: 'markers',
      meta: { estimate: { key: 'mean', ...target } },
      ...flip(horizontal, [center + shift], [mean]),
      marker: {
        symbol: style.symbol ?? 'diamond',
        size,
        color: stroke,
        line: { color: 'white', width: 1.25 },
      },
      ...(bar && { [horizontal ? 'error_x' : 'error_y']: bar }),
      hovertemplate:
        heading +
        'Mean ' +
        fmt(mean, 4) +
        '<br>Sample SD ' +
        (sd == null ? 'unavailable for one observation' : fmt(sd, 4)) +
        '<extra></extra>',
    })
  }
  return marks
}

export function marginalTraces(a, d, axis, pixels) {
  const layers = d.marginals[axis]
  const groups = layers.groups
  return groups.flatMap((group, i) => {
    const style = groupStyle({ a, d }, group)
    const position = axis === 'x' ? groups.length - 1 - i : i
    return summaryTraces(
      group.stats,
      layers,
      style,
      axis === 'x',
      position,
      1,
      pixels / groups.length,
      safe(d[axis + 'Name']),
      { individual: true, variable: axesOf(a.c)[axis], focus: group.entry?.values ?? [] },
    )
  })
}

function samples(panel) {
  const { d, data, dots, focusRow, styled, measure, shapes, annotations, compact } = panel
  const { type, horizontal } = d
  const box = type === 'Box plot'
  const means = type === 'Group means'
  d.samples.forEach((s, index) => {
    if (!s.n) return
    const i = s.index ?? index
    const position = s.position ?? i
    const width = s.width ?? 1
    const step = panel.step * width
    const style = groupStyle(panel, s)
    const across = (value, w, dash) => {
      const lo = position - w / 2
      const hi = position + w / 2
      return horizontal
        ? line(value, lo, value, hi, dash, style.stroke)
        : line(lo, value, hi, value, dash, style.stroke)
    }
    const { rows, q1, q3, median, mean } = s
    const details = [safe(d.labels[i])]
    if (style.name) details.push(style.name)
    if (means || measure === 'mean') details.push('Mean ' + fmt(mean))
    if (box || measure === 'median') details.push('Median ' + fmt(median))
    if (box) details.push('Q1 ' + fmt(q1) + ' · Q3 ' + fmt(q3))
    const hovertemplate = details.join('<br>') + '<extra></extra>'
    // Match a Plotly box plot with points on its left (or above it after
    // rotation). Jittering through the box can hide the median and whiskers.
    const spread = width * Math.min(0.9, 218 / step)
    const span = width * Math.min(94 / step, box ? 0.42 : 0.49)
    const layers = d.inline ?? (box ? { fiveNumber: true } : null)
    const reserved = layers?.meanSd && layers.fiveNumber ? 0.54 : 0.38
    if (layers) {
      const center = position + (0.45 - reserved / 2) * spread
      data.push(
        ...summaryTraces(
          s,
          layers,
          { ...style, stroke: style.stroke ?? color(i) },
          horizontal,
          center,
          reserved * spread,
          reserved * Math.min(230, step),
          safe(d.labels[i]),
          {
            ...(panel.a.method === 'grouped'
              ? { group: d.labels[i] }
              : { individual: true, variable: panel.a.c.y }),
            focus: s.entry?.values ?? [],
          },
        ),
      )
    }
    if (means && measure !== 'mean') {
      shapes.push(across(mean, span, 'solid'))
      data.push({
        type: 'scatter',
        mode: 'markers',
        ...flip(horizontal, [position], [mean]),
        marker: {
          size: 10,
          color: style.stroke ?? color(i),
          line: { color: 'white', width: 1.5 },
          ...(style.symbol && { symbol: style.symbol }),
        },
        hovertemplate,
      })
      if (!measure && !compact && (horizontal || step > fmt(mean).length * 7 + 5)) {
        const { x, y } = flip(horizontal, position, mean)
        annotations.push(label(panel, x, y, fmt(mean)))
      }
    }
    if (measure) {
      const v = s[measure]
      const { x, y } = flip(horizontal, position, v)
      const caption = (measure === 'mean' ? 'Mean ' : 'Median ') + fmt(v)
      shapes.push(across(v, 0.89 * width, 'dash'))
      data.push({
        type: 'scatter',
        mode: 'markers',
        x: [x],
        y: [y],
        marker: {
          size: 9,
          color: style.stroke ?? ink,
          line: { color: 'white', width: 1.5 },
          ...(style.symbol && { symbol: style.symbol }),
        },
        hovertemplate,
      })
      if (
        !compact &&
        (horizontal ? step > 18 && (!box || panel.width >= 310) : step > caption.length * 7 + 5)
      ) {
        if (box) {
          // Leave the box unobscured by placing its summary along the margin.
          annotations.push(
            horizontal
              ? { ...label(panel, panel.xRange[0], y, caption), xshift: 5 }
              : { ...label(panel, x, panel.yRange[1], caption), yshift: -1 },
          )
        } else annotations.push(label(panel, x, y, caption))
      }
    }

    rows.forEach((p, j) => {
      if (!dots.sampled(p, j) || (!styled && means && p.i !== focusRow)) return
      const offset = ((j * 0.618034) % 1) - 0.5
      const jitter = layers
        ? (offset * (0.76 - reserved) - reserved / 2 - 0.04) * spread
        : offset * width * Math.min(150 / step, 0.78)
      const { x, y } = flip(horizontal, position + jitter, p.y)
      dots.add(p, x, y, i, layers && !styled ? 2.8 : 3.8)
    })
  })
}

function packed({ d, dots, scales, width, height, xRange, yRange }) {
  // Pack in pixels to preserve the symbols' aspect ratio. Store the positions
  // in data units so both versions of the generated code use this same packing.
  const dx = (xRange[1] - xRange[0]) / width
  const dy = (yRange[1] - yRange[0]) / height
  const X = (v) => (v - xRange[0]) / dx
  const Y = (v) => (v - yRange[0]) / dy
  const geometry = { X, Y, xStep: Math.abs(1 / dx), yStep: Math.abs(1 / dy) }
  const packed = heatmapDots(d, geometry, scales.size ? 1.85 : 1)
  packed.forEach((dot, index) => {
    const p = d.points[index]
    if (!dot || !dots.sampled(p, index)) return
    dots.add(p, xRange[0] + dot.x * dx, yRange[0] + dot.y * dy, 0, dot.r)
  })
}

// Rows left out of the analysis stay in place as hollow markers. The dotted
// line is the fit with every point, to compare with the current one.
export function leftOutTraces(d, { here, xRange, focusRow }) {
  const { points, fit } = d.leftOut
  const marks = points.filter((p) => here(p.i))
  const data = []
  if (marks.length)
    data.push({
      type: 'scatter',
      mode: 'markers',
      x: marks.map((p) => p.x),
      y: marks.map((p) => p.y),
      customdata: marks.map((p) => p.i),
      marker: {
        symbol: 'circle-open',
        color: '#5b6275',
        size: uniform(marks.map((p) => (p.i === focusRow ? 15 : 10))),
        line: { width: uniform(marks.map((p) => (p.i === focusRow ? 3 : 2))) },
      },
      text: marks.map((p) => 'Row ' + (p.i + 1) + ' · left out'),
      hovertemplate: d.scatter
        ? safe(d.xName) + '  %{x}<br>' + safe(d.yName) + '  %{y}<br>' + textHover
        : textHover,
    })
  const [lo, hi] = xRange
  const at = (x) => fit.intercept + fit.slope * x
  return { data, shapes: fit ? [line(lo, at(lo), hi, at(hi), 'dot', '#8b91a5')] : [] }
}

export function panelTraces(options) {
  const { d, xRange, yRange, width, height, guide, focusRow } = options
  const scales = d.reference == null ? (options.scales ?? d.scales) : {}
  const styled = Object.keys(scales).length > 0
  const data = [],
    shapes = [],
    annotations = []
  const step = d.horizontal ? height / Math.abs(yRange[1] - yRange[0]) : width / (xRange[1] - xRange[0])
  const panel = {
    ...options,
    data,
    shapes,
    annotations,
    scales,
    styled,
    step,
    dots: observationLayer({ ...options, data, scales }),
    focus: focusRow == null ? null : d.points.find((p) => p.i === focusRow),
    measure: ['mean', 'median'].includes(guide) ? guide : null,
  }
  if (d.scatter) scatter(panel)
  else if (d.bins) histogram(panel)
  else if (d.cells) heatmap(panel)
  else if (d.marks.length) bars(panel)
  else if (d.type === 'Paired values') paired(panel)
  else if (d.samples) samples(panel)
  if (styled && d.cells) packed(panel)
  panel.dots.draw()
  return { data, shapes, annotations }
}
