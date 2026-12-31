import { analyze } from './analysis.js'
import { hasAxis } from './axes.js'

// Each plot lists the rows its reader has tried leaving out, as { row, out }.
// A row stays listed while `out` is false so it can be switched back off again.

/** The rows that are left out at the moment. */
export const rowsOut = (leftOut = []) => new Set(leftOut.filter((p) => p.out).map((p) => p.row))

export const withoutRows = (indices, out) => (out.size ? indices.filter((i) => !out.has(i)) : indices)

export function setRowOut(leftOut = [], row, out) {
  return leftOut.some((p) => p.row === row)
    ? leftOut.map((p) => (p.row === row ? { row, out } : p))
    : [...leftOut, { row, out }]
}

/** Follow rows to their new positions after some are deleted from the worksheet. */
export function moveRows(leftOut = [], before, after) {
  if (!leftOut.length || before.length === after.length) return leftOut
  const positions = new Map(after.map((row, i) => [row, i]))
  return leftOut
    .map((p) => ({ ...p, row: positions.get(before[p.row]) }))
    .filter((p) => p.row !== undefined)
}

const finite = (fit) => fit && Number.isFinite(fit.slope) && Number.isFinite(fit.intercept)

/** Where to draw the rows left out of a plot, and the line fitted with them.
 * Points are in screen coordinates. Charts of counts have no place for one row.
 */
export function leftOutMarks(a, d, rows) {
  const { c, data } = a
  if (!rows.length || !hasAxis(c)) return null
  const number = (i) => data.columns[i]?.type === 'number'
  const cell = (row, i) => data.rows[row][i]
  const points = []
  let fit = null
  if (d.type === 'Scatterplot' && number(c.x) && number(c.y)) {
    for (const i of rows) {
      const x = cell(i, c.x)
      const y = cell(i, c.y)
      if (x != null && y != null) points.push({ i, x, y })
    }
    // Groups each have a line of their own, and none describes all the points.
    if (c.line && !a.strata && points.length) {
      const everyone = [...a.indices, ...rows].sort((l, r) => l - r)
      const all = analyze(data, { ...c, method: 'scatter', extras: [], line: true, wide: false }, everyone)
      if (finite(all.fit)) fit = { slope: all.fit.slope, intercept: all.fit.intercept }
    }
  } else if (['Residual plot', 'Fitted vs. observed'].includes(d.type)) {
    // The residual from a line that was fitted without the point.
    if (a.strata || c.extras.length || !finite(a.fit)) return null
    for (const i of rows) {
      const x = cell(i, c.x)
      const y = cell(i, c.y)
      if (x == null || y == null) continue
      const fitted = a.fit.intercept + a.fit.slope * x
      points.push({ i, x: fitted, y: d.type === 'Residual plot' ? y - fitted : y })
    }
  } else if (d.type === 'Dot plot' && !c.wide) {
    for (const i of rows) {
      const value = cell(i, c.y)
      const group = c.x >= 0 ? d.labels.indexOf(String(cell(i, c.x))) : 0
      if (value == null || group < 0) continue
      points.push(d.horizontal ? { i, x: value, y: group } : { i, x: group, y: value })
    }
  }
  return points.length ? { points, fit } : null
}

/** Keep the axes still, so a point can be compared before and after leaving it out. */
export function withLeftOut(a, d, rows = []) {
  const leftOut = leftOutMarks(a, d, rows)
  if (!leftOut) return d
  const widen = (domain, key) =>
    domain && [
      Math.min(domain[0], ...leftOut.points.map((p) => p[key])),
      Math.max(domain[1], ...leftOut.points.map((p) => p[key])),
    ]
  const next = { ...d, leftOut }
  if (d.scatter || d.horizontal) next.xDomain = widen(d.xDomain, 'x')
  if (d.scatter || !d.horizontal) next.yDomain = widen(d.yDomain, 'y')
  return next
}
