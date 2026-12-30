import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { plotFor, studyFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { moveRows, rowsOut, setRowOut, withLeftOut, withoutRows } from '../src/leftOut.js'
import { plotData } from '../src/plotData.js'
import { currentAnalysis, currentDataset, initialWorkspace, workspaceReducer } from '../src/workspaceState.js'

const text = 'X,Y,Group\n1,2.1,a\n2,3.9,a\n3,6.2,b\n4,7.8,b\n5,10.1,b\n12,3,c'
const data = parseCSV(text, 'Outlier')
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' is not ' + b)
const apply = (h, type, params) => workspaceReducer(h, { type, ...params })
const active = (h) => currentAnalysis(currentDataset(h.now))
const states = (h) => active(h).leftOut.map((p) => [p.row, p.out])
const all = data.rows.map((_, i) => i)
const scatter = { ...plotFor(data, { x: 0, y: 1 }), line: true }
const fitWithout = (...rows) => analyzeWorkspace(data, scatter, withoutRows(all, new Set(rows)))

test('leaving out rows refits the line and statistics', () => {
  // Reference values from lm() and cor() in R.
  close(fitWithout().fit.slope, -0.03548387)
  close(fitWithout(5).fit.slope, 1.99000000)
  close(fitWithout(5).fit.intercept, 0.05000000)
  close(fitWithout(0, 5).fit.slope, 2.02000000)
  assert.equal(fitWithout(0, 5).r.n, 4)
})

test('each row switches on and off by itself, with undo', () => {
  let h = initialWorkspace(data)
  h = apply(h, 'leaveOut', { row: 5, out: true })
  h = apply(h, 'leaveOut', { row: 0, out: true })
  assert.deepEqual(states(h), [[5, true], [0, true]])
  h = apply(h, 'leaveOut', { row: 5, out: false })
  assert.deepEqual(states(h), [[5, false], [0, true]])
  assert.deepEqual([...rowsOut(active(h).leftOut)], [0])
  assert.deepEqual(states(apply(h, 'undo')), [[5, true], [0, true]])
  assert.deepEqual(states(apply(h, 'forgetRows', { row: 0 })), [[5, false]])
  assert.deepEqual(states(apply(h, 'forgetRows')), [])
  assert.deepEqual(setRowOut([], 2, true), [{ row: 2, out: true }])
})

test('rows left out belong to one plot, and a duplicate starts with the same ones', () => {
  let h = apply(initialWorkspace(data), 'leaveOut', { row: 5, out: true })
  const first = active(h).id
  h = apply(h, 'duplicatePlot')
  h = apply(h, 'forgetRows')
  assert.deepEqual(states(h), [])
  assert.deepEqual(states(apply(h, 'selectPlot', { id: first })), [[5, true]])
  assert.deepEqual(states(apply(h, 'newPlot')), [])
})

test('rows left out are followed when others are deleted or edited', () => {
  let h = initialWorkspace(data)
  h = apply(h, 'leaveOut', { row: 5, out: true })
  h = apply(h, 'leaveOut', { row: 1, out: true })
  const rows = data.rows.filter((_, i) => i !== 1 && i !== 2)
  assert.deepEqual(states(apply(h, 'edit', { data: { ...data, rows } })), [[3, true]])
  const edited = data.rows.map((row, i) => (i === 5 ? [12, 4, 'c'] : row))
  assert.deepEqual(states(apply(h, 'edit', { data: { ...data, rows: edited } })), [[5, true], [1, true]])
  assert.deepEqual(moveRows([{ row: 0, out: true }], data.rows, [...data.rows, [null, null, null]]), [{ row: 0, out: true }])
})

test('a point left out stays on the plot, on the same axes', () => {
  const a = fitWithout(5)
  const before = plotData(fitWithout(), 'Scatterplot')
  const d = withLeftOut(a, plotData(a, 'Scatterplot'), [5])
  assert.deepEqual(d.leftOut.points, [{ i: 5, x: 12, y: 3 }])
  assert.deepEqual([d.xDomain, d.yDomain], [before.xDomain, before.yDomain])
  close(d.leftOut.fit.slope, -0.03548387)
  // The residual comes from the line fitted without the point.
  const model = analyzeWorkspace(data, studyFor(data, scatter, 'regression'), all.slice(0, 5))
  const residual = withLeftOut(model, plotData(model, 'Residual plot'), [5])
  close(residual.leftOut.points[0].y, -20.93000000)
  // A plot of counts has nowhere to put it.
  const one = analyzeWorkspace(data, plotFor(data, { x: 1, y: -1 }), all.slice(0, 5))
  assert.equal(withLeftOut(one, plotData(one, 'Histogram'), [5]).leftOut, undefined)
  // Its group disappears with its only member.
  const dots = analyzeWorkspace(data, plotFor(data, { x: 2, y: 1 }), withoutRows(all, new Set([0, 5])))
  assert.deepEqual(withLeftOut(dots, plotData(dots, 'Dot plot'), [0, 5]).leftOut.points, [{ i: 0, x: 0, y: 2.1 }])
})

test('filters and left-out rows combine', () => {
  const shown = filterIndices(data, [{ index: 2, op: 'ne', value: 'b' }])
  assert.deepEqual(withoutRows(shown, new Set([0, 3])), [1, 5])
  assert.match(analyzeWorkspace(data, scatter, []).error, /putting a row back/)
})
