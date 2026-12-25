// Center each row of observations inside its heatmap cell.
function grid(n, center, width, start, end, radius, spacing) {
  if (!n) return null
  const height = Math.abs(end - start)
  const across = Math.max(1, Math.round(Math.sqrt((n * width) / height)))
  const rows = Math.ceil(n / across)
  const columns = Math.ceil(n / rows)
  const dx = Math.min(width / columns, spacing)
  const dy = Math.min(height / rows, spacing)
  let row = 0,
    col = 0
  return () => {
    const count = Math.floor(n / rows) + (row < n % rows ? 1 : 0)
    const x = center + (col - (count - 1) / 2) * dx
    const y = (start + end) / 2 + (row - (rows - 1) / 2) * dy
    if (++col === count) {
      col = 0
      row++
    }
    return { x, y, r: radius }
  }
}

// Return screen coordinates indexed by positions in d.points, including null
// for categories outside the displayed range. Size uses a shared reference
// density so equally sized values remain comparable across groups and facets.
export function heatmapDots(d, { X, Y, xStep, yStep }, maxRadius = 1) {
  const radius = (pitch) => Math.min(5, Math.max(1.7, (pitch * 0.43) / maxRadius))
  const groups = new Map(d.labels.map((label) => [label, new Map()]))
  const width = Math.max(1, xStep - 4)
  const height = Math.max(1, yStep - 4)
  const pitch = Math.min(width, height, Math.sqrt((width * height) / d.maxCount))
  const r = radius(pitch)
  const spacing = Math.min(pitch, r * maxRadius * 2.6)
  for (const { i, j, n } of d.cells) {
    const start = Y(j) - height / 2
    const dots = grid(n, X(i), width, start, start + height, r, spacing)
    groups.get(d.labels[i]).set(d.rowLabels[j], dots)
  }
  return d.points.map(({ x, y }) => groups.get(x)?.get(y)?.() ?? null)
}
