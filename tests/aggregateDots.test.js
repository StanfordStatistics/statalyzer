import test from 'node:test'
import assert from 'node:assert/strict'
import { heatmapDots } from '../src/aggregateDots.js'
import { analyze, filterIndices } from '../src/analysis.js'
import { plotFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { facetPlotData, plotData } from '../src/plotData.js'

const sample = parseCSV(`Group,Result,Before,After
A,yes,1,4
B,no,2,7
A,other,2,5
B,yes,4,3
B,no,5,7
A,no,6,7
A,yes,7,9
B,other,7,8`)

function prepare(data = sample) {
  const c = plotFor(data, { x: 0, y: 1 })
  const a = analyze(data, { ...c, bins: 3 }, filterIndices(data, []))
  assert.ifError(a.error)
  return a
}

const geometry = { X: (i) => 45 + i * 90, Y: (j) => 180 - j * 60, xStep: 90, yStep: 60 }

test('heatmap dots keep their category coordinates and a global size reference', () => {
  const a = prepare()
  const all = plotData(a, 'Heatmap')
  const g = geometry
  const panel = facetPlotData(a, all, [6, 0, 4])
  const dots = heatmapDots(panel, g, 1.85)
  const reference = heatmapDots(all, g, 1.85)[0].r
  dots.forEach(({ x, y, r }, i) => {
    const p = panel.points[i]
    assert.ok(Math.abs(g.X(panel.labels.indexOf(p.x)) - x) < g.xStep / 2)
    assert.ok(Math.abs(g.Y(panel.rowLabels.indexOf(p.y)) - y) < g.yStep / 2)
    assert.equal(r, reference)
  })
  assert.notDeepEqual(dots[0], dots[1])
  assert.deepEqual(heatmapDots(panel, g, 1.85), dots)
})

test('clipped labels and series leave null positions in the point array', () => {
  const data = parseCSV(
    'Group,Result\n' + Array.from({ length: 24 }, (_, i) => 'g' + i + ',s' + (i % 10)).join('\n'),
  )
  const a = prepare(data)
  const d = plotData(a, 'Heatmap')
  const dots = heatmapDots(d, geometry)
  assert.equal(dots.length, data.rows.length)
  dots.forEach((dot, i) => assert.equal(dot === null, i >= 20 || i % 10 >= 8))
})
