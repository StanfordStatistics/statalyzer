// Saved analyses from before faceting have neither assignment.
export const facetsOf = (c) => c.facets ?? { row: -1, col: -1 }

export function placeFacet(facets, role, i) {
  const other = role === 'row' ? 'col' : 'row'
  return i >= 0 && facets[other] === i ? { row: facets.col, col: facets.row } : { ...facets, [role]: i }
}

// Preserve literal category names even when a dataset already has a “Missing” group.
export function missingLabel(seen) {
  let missing = 'Missing'
  for (let suffix = 2; seen.has(missing); suffix++) missing = 'Missing (' + suffix + ')'
  return missing
}

function dimension(data, points, column) {
  if (!points.length || !data.columns[column]) return { labels: [''], index: () => 0 }

  const value = (i) => data.rows[i][column] ?? null
  const seen = new Set()
  for (const point of points) seen.add(value(point.i))
  const levels = [...seen]
  if (data.columns[column].type === 'number') {
    levels.sort((a, b) => (a === null ? 1 : b === null ? -1 : a - b))
  }

  const missing = missingLabel(seen)
  const positions = new Map()
  const labels = levels.map((v, index) => {
    positions.set(v, index)
    return v === null ? missing : String(v)
  })
  return { labels, index: (i) => positions.get(value(i)) }
}

export function partition(data, points, facets) {
  const row = dimension(data, points, facets.row)
  const col = dimension(data, points, facets.col)
  // Only occupied cells allocate arrays. Each position indexes the plotted points,
  // which can omit source rows or contain two measurements from the same row.
  const cells = new Map()
  points.forEach(({ i }, position) => {
    const key = row.index(i) * col.labels.length + col.index(i)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(position)
  })
  return { rows: row.labels, cols: col.labels, cells }
}

export function facetPage(total, limit, page = 0) {
  const index = Math.max(0, Math.min(page, Math.ceil(total / limit) - 1))
  const start = index * limit
  return { index, start, length: Math.min(limit, total - start), total }
}

// A hover reflows the plots already on screen without assigning the new column.
// New slots have no source, even when their eventual subset is nonempty.
export function previewSource(before, after, row, col, shownRows, shownCols) {
  const moved =
    (before.row >= 0 && before.row === after.col) || (before.col >= 0 && before.col === after.row)
  const [r, c] = moved ? [col, row] : [row, col]
  return r < shownRows && c < shownCols ? [r, c] : null
}
