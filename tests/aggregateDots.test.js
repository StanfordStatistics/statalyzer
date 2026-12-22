import test from 'node:test'
import assert from 'node:assert/strict'
import { aggregateDots, barWidth } from '../src/aggregateDots.js'
import { analyze, filterIndices } from '../src/analysis.js'
import { plotFor, studyFor } from '../src/axes.js'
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

function prepare(x, y, method, data = sample) {
  const config = plotFor(data, { x, y })
  const c = method ? studyFor(data, config, method) : config
  const a = analyze(data, { ...c, bins: 3 }, filterIndices(data, []))
  assert.ifError(a.error)
  return a
}

function geometry(d) {
  const X = (i) => 45 + i * 90
  const Y = (j) => 180 - j * 60
  const xy = (u, v) => (d.horizontal ? [v, u] : [u, v])
  const value = (n) => (d.horizontal ? 2 * n : 200 - 2 * n)
  const along = d.bins ? (n) => (d.horizontal ? 180 - n * 20 : 20 + n * 20) : d.horizontal ? Y : X
  return { X, Y, along, value, xy, step: d.horizontal ? 60 : 90, xStep: 90, yStep: 60 }
}

const inside = (v, a, b) => assert.ok(v > Math.min(a, b) && v < Math.max(a, b))

test('count and percent dots occupy their bar segment on either axis and in a facet', () => {
  for (const a of [prepare(0, -1), prepare(-1, 0), prepare(0, 1), prepare(0, 1, 'twoProp')]) {
    for (const type of ['Bar chart', 'Relative frequency']) {
      const all = plotData(a, type)
      for (const d of [all, facetPlotData(a, all, [6, 2, 0, 5])]) {
        const g = geometry(d)
        const dots = aggregateDots(a, d, g)
        assert.equal(dots.length, d.points.length)
        assert.equal(new Set(dots.map(({ x, y }) => [x, y].join(','))).size, dots.length)
        dots.forEach(({ x, y }, i) => {
          const p = d.points[i]
          const mark = d.marks.find((m) =>
            a.groups.length
              ? m.label === p.x && (m.s === null ? p.y !== a.r.success : p.y === m.s)
              : m.label === p.y,
          )
          const [u, v] = g.xy(x, y)
          assert.ok(Math.abs(g.along(mark.i) - u) < barWidth(g.step) / 2)
          inside(v, g.value(mark.base), g.value(mark.base + mark.height))
        })
      }
    }
  }
})

test('heatmap dots keep their category coordinates and a global size reference', () => {
  const a = prepare(0, 1)
  const all = plotData(a, 'Heatmap')
  const g = geometry(all)
  const panel = facetPlotData(a, all, [6, 0, 4])
  const dots = aggregateDots(a, panel, g, 1.85)
  const reference = aggregateDots(a, all, g, 1.85)[0].r
  dots.forEach(({ x, y, r }, i) => {
    const p = panel.points[i]
    assert.ok(Math.abs(g.X(panel.labels.indexOf(p.x)) - x) < g.xStep / 2)
    assert.ok(Math.abs(g.Y(panel.rowLabels.indexOf(p.y)) - y) < g.yStep / 2)
    assert.equal(r, reference)
  })
  assert.notDeepEqual(dots[0], dots[1])
  assert.deepEqual(aggregateDots(a, panel, g, 1.85), dots)
})

test('clipped labels and series leave null positions in the point array', () => {
  const data = parseCSV(
    'Group,Result\n' + Array.from({ length: 24 }, (_, i) => 'g' + i + ',s' + (i % 10)).join('\n'),
  )
  const a = prepare(0, 1, undefined, data)
  for (const type of ['Heatmap', 'Bar chart', 'Relative frequency']) {
    const d = plotData(a, type)
    const dots = aggregateDots(a, d, geometry(d))
    assert.equal(dots.length, data.rows.length)
    dots.forEach((dot, i) => assert.equal(dot === null, i >= 20 || i % 10 >= 8))
  }
})

test('histogram and difference dots stay in the correct bins, including the upper endpoint', () => {
  for (const a of [prepare(-1, 2), prepare(2, -1), prepare(2, 3, 'pairedT')]) {
    const all = plotData(a, a.method === 'pairedT' ? 'Differences' : 'Histogram')
    for (const d of [all, facetPlotData(a, all, [1, 2, 6, 7])]) {
      const g = geometry(d)
      const dots = aggregateDots(a, d, g, 1.85)
      const counts = d.bins.map(() => 0)
      dots.forEach(({ x, y, r }, i) => {
        const p = d.points[i]
        const v = d.type === 'Differences' ? p.y - p.x : p.y
        const j = d.bins.findIndex(({ lo, hi }, k) => v >= lo && (v < hi || k === d.bins.length - 1))
        const { lo, hi, n } = d.bins[j]
        const [u, w] = g.xy(x, y)
        inside(u, g.along(lo), g.along(hi))
        inside(w, g.value(0), g.value(n))
        assert.ok(r > 0 && r <= 5)
        counts[j]++
      })
      assert.deepEqual(
        counts,
        d.bins.map((b) => b.n),
      )
    }
  }
})
