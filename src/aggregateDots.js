export const barWidth = (step) => Math.min(108, step * 0.67)

// Place observations in source order, centering short rows. For stacks, fill
// the exact interval represented by a segment. Inside a heatmap cell, use the
// same compact spacing throughout so small groups occupy less space.
function grid(n, center, width, start, end, radius, xy, spacing) {
  if (!n) return null
  const height = Math.abs(end - start)
  const across = Math.max(1, Math.round(Math.sqrt((n * width) / height)))
  const rows = Math.ceil(n / across)
  const columns = Math.ceil(n / rows)
  const dx = Math.min(width / columns, spacing ?? Infinity)
  const dy = Math.sign(end - start) * Math.min(height / rows, spacing ?? Infinity)
  let row = 0,
    col = 0
  return () => {
    const count = Math.floor(n / rows) + (row < n % rows ? 1 : 0)
    const [x, y] = xy(
      center + (col - (count - 1) / 2) * dx,
      (start + end) / 2 + (row - (rows - 1) / 2) * dy,
    )
    if (++col === count) {
      col = 0
      row++
    }
    return { x, y, r: radius }
  }
}

function largestGroup(a) {
  if (!a.groups.length) return a.points.length
  const sizes = new Map()
  let largest = 1
  for (const { x } of a.points) {
    const count = (sizes.get(x) ?? 0) + 1
    sizes.set(x, count)
    largest = Math.max(largest, count)
  }
  return largest
}

// Return screen coordinates indexed by positions in d.points, including null
// for categories outside the displayed range. Size uses a shared reference
// density so equally sized values remain comparable across groups and facets.
export function aggregateDots(a, d, { X, Y, along, value, xy, step, xStep, yStep }, maxRadius = 1) {
  const radius = (pitch) => Math.min(5, Math.max(1.7, (pitch * 0.43) / maxRadius))
  const stackRadius = (width, unit) => radius(Math.min(width, Math.sqrt(width * unit)))
  const pixels = (amount) => Math.abs(value(amount) - value(0))

  if (d.bins) {
    if (d.reference != null) return d.points.map(() => null)
    const stacks = d.bins.map(({ lo, hi, n }) => {
      const span = Math.abs(along(hi) - along(lo))
      const width = span - 2 * Math.min(0.5, span / 5)
      const center = (along(hi) + along(lo)) / 2
      return grid(n, center, width, value(0), value(n), stackRadius(width, pixels(1)), xy)
    })
    return d.points.map(({ x, y }) => {
      const measurement = d.type === 'Differences' ? y - x : y
      const index = Math.floor((measurement - d.bins[0].lo) / d.binWidth)
      return stacks[Math.max(0, Math.min(stacks.length - 1, index))]?.() ?? null
    })
  }

  const groups = new Map(d.labels.map((label) => [label, new Map()]))
  if (d.cells) {
    const width = Math.max(1, xStep - 4)
    const height = Math.max(1, yStep - 4)
    const pitch = Math.min(width, height, Math.sqrt((width * height) / d.maxCount))
    const r = radius(pitch)
    const spacing = Math.min(pitch, r * maxRadius * 2.6)
    for (const { i, j, n } of d.cells) {
      const start = Y(j) - height / 2
      const dots = grid(n, X(i), width, start, start + height, r, xy, spacing)
      groups.get(d.labels[i]).set(d.rowLabels[j], dots)
    }
    return d.points.map(({ x, y }) => groups.get(x)?.get(y)?.() ?? null)
  }

  const width = barWidth(step)
  const unit = d.type === 'Relative frequency' ? pixels(100) / largestGroup(a) : pixels(1)
  const r = stackRadius(width, unit)
  for (const { i, label, s, n, base, height } of d.marks) {
    groups.get(label).set(s, grid(n, along(i), width, value(base), value(base + height), r, xy))
  }
  return d.points.map(({ x, y }) => {
    if (!a.groups.length) return groups.get(y)?.get(null)?.() ?? null
    const outcome = a.r.success != null && y !== a.r.success ? null : y
    return groups.get(x)?.get(outcome)?.() ?? null
  })
}
