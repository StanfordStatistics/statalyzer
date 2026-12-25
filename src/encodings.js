import { palette } from './plotlyTheme.js'
import { missingLabel } from './facets.js'

export const channels = ['color', 'size', 'shape']

export const usesBars = (type) =>
  ['Histogram', 'Differences', 'Bar chart', 'Relative frequency'].includes(type)

export function encodingError(data, role, index, type) {
  if (index === -1) return null
  const column = data.columns[index]
  if (!column || !channels.includes(role)) return 'Drag a column header to color, size or shape.'
  if (usesBars(type)) {
    if (role !== 'color') return 'Bars only support color.'
    if (column.type !== 'category')
      return 'Use a categorical column for color. Click the column type icon to change it.'
  }
  if (role === 'size' && column.type !== 'number') return 'Use a quantitative column for size.'
  if (role === 'shape' && column.type !== 'category') return 'Use a categorical column for shape.'
  return null
}

const palettes = {
  color: palette.slice(0, 8),
  shape: ['circle', 'square', 'triangle', 'diamond', 'plus', 'cross'],
}
const missing = { color: '#888b99', shape: 'triangle-down', size: 0.4 }

function categorical(points, read, role, indices) {
  const counts = new Map()
  for (const { i } of points) {
    const level = read(i)
    counts.set(level, (counts.get(level) ?? 0) + 1)
  }
  const uniqueLabel = (base) => {
    let text = base
    for (let n = 2; counts.has(text); n++) text = base + ' (' + n + ')'
    return text
  }
  const palette = palettes[role]
  const levels = [...counts.keys()].filter((v) => v != null)
  // For a busy column, give the most frequent levels their own symbols.
  const overflow = levels.length > palette.length
  levels.sort(
    (a, b) => (overflow && counts.get(b) - counts.get(a)) || String(a).localeCompare(String(b)),
  )
  const kept = overflow ? levels.slice(0, palette.length - 1) : levels
  const styles = new Map(kept.map((v, i) => [v, palette[i]]))
  const entries = kept.map((level) => ({ label: String(level), value: styles.get(level) }))
  if (overflow) {
    const label = uniqueLabel('Other (' + (levels.length - kept.length) + ' categories)')
    entries.push({ label, value: palette.at(-1) })
  }
  if (counts.has(null)) {
    styles.set(null, missing[role])
    // Use the same label as the tables even if a literal "Missing" occurs
    // only in rows without a value on the plotted axis.
    const label = missingLabel(indices ? new Set(indices.map(read)) : counts)
    entries.push({ label, value: missing[role] })
  }
  return { entries, overflow, get: (i) => styles.get(read(i)) ?? palette.at(-1) }
}

// Decrease lightness as values rise. For size, interpolate area and retain a
// visible minimum so even zero, negative and missing observations stay visible.
function continuous(role, fraction) {
  if (role === 'size') return Math.sqrt(0.65 ** 2 + fraction * (1.85 ** 2 - 0.65 ** 2))
  const r = Math.round(70 - 17 * fraction)
  const g = Math.round(180 - 158 * fraction)
  const b = Math.round(206 - 84 * fraction)
  return `rgb(${r}, ${g}, ${b})`
}

function quantitative(points, read, role) {
  let low = Infinity,
    high = -Infinity,
    missingSeen = false
  for (const { i } of points) {
    const v = read(i)
    if (v == null) missingSeen = true
    else {
      low = Math.min(low, v)
      high = Math.max(high, v)
    }
  }
  // Halve extreme endpoints before subtracting if the span would overflow.
  const divisor = Number.isFinite(high - low) ? 1 : 2
  const span = high / divisor - low / divisor
  function style(v) {
    if (v == null) return missing[role]
    const t = low === high ? 0.5 : (v / divisor - low / divisor) / span
    return continuous(role, Math.max(0, Math.min(1, t)))
  }
  const entries = []
  if (low <= high) {
    const mid = divisor === 1 ? low + span / 2 : low / 2 + high / 2
    const ticks = [...new Set([low, mid, high])]
    const labels = ticks.map((v) => {
      const rounded = +v.toPrecision(5)
      return String(Number.isFinite(rounded) ? rounded : v)
    })
    const distinct = new Set(labels).size === ticks.length
    ticks.forEach((v, i) => entries.push({ label: distinct ? labels[i] : String(v), value: style(v) }))
  }
  if (missingSeen) entries.push({ label: 'Missing', value: missing[role] })
  return { entries, get: (i) => style(read(i)) }
}

// Build these once from all plotted observations. Each facet looks up its marks
// by source row, even after filtering or stacking measurements from a row.
export function scalesFor({ data, c, points, indices }, type = c.plot) {
  const scales = {}
  for (const role of channels) {
    const index = c[role]
    if (!Number.isInteger(index) || index < 0 || encodingError(data, role, index, type)) continue
    const { name, type: kind } = data.columns[index]
    const read = (i) => data.rows[i][index] ?? null
    const scale = kind === 'number' ? quantitative : categorical
    scales[role] = { name, ...scale(points, read, role, indices) }
  }
  return scales
}
