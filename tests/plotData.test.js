import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, filterIndices } from '../src/analysis.js'
import { plotFor, studyFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { partition } from '../src/facets.js'
import { facetPlotData, plotData } from '../src/plotData.js'

const data = parseCSV(`Before,After,Group,Outcome,Site
0,99,C,yes,Other
1,3,A,yes,East
2,4,A,yes,West
3,5,B,no,West
4,7,A,no,East
5,8,B,yes,West
6,10,B,no,West`)
const kept = filterIndices(data, [{ index: 0, op: 'gt', value: 0 }])
const facets = { row: -1, col: 4 }

function plots(x, y, type, method) {
  const c = plotFor(data, { x, y }, { facets, color: type === 'Scatterplot' ? 2 : -1 })
  const config = method ? studyFor(data, c, method) : c
  const a = analyze(data, { ...config, bins: 3, line: true, band: true }, kept)
  assert.ifError(a.error)
  const all = plotData(a, type)
  const { cells } = partition(data, a.points, facets)
  const panel = (i) => facetPlotData(a, all, cells.get(i))
  return { a, all, east: panel(0), west: panel(1) }
}

test('histogram scales and bins use the filtered sample before splitting, guides use the panel', () => {
  const { all, east, west } = plots(-1, 1, 'Histogram')
  assert.deepEqual(all.binDomain, [3, 10])
  assert.deepEqual(
    east.points.map((p) => p.i),
    [1, 4],
  )
  assert.deepEqual(east.xDomain, [0, 3])
  assert.deepEqual(east.yDomain, [3, 10])
  assert.equal(east.stats.mean, 5)
  assert.equal(west.stats.median, 6.5)
  for (const [i, { lo, hi, n }] of all.bins.entries()) {
    for (const d of [east, west]) assert.deepEqual([d.bins[i].lo, d.bins[i].hi], [lo, hi])
    assert.equal(east.bins[i].n + west.bins[i].n, n)
  }
})

test('missing groups keep their positions without adding observations or summary guides', () => {
  const { east, west } = plots(1, 2, 'Group means')
  assert.deepEqual(east.labels, ['A', 'B'])
  assert.deepEqual(east.xDomain, west.xDomain)
  assert.equal(east.samples[0].mean, 5)
  assert.deepEqual(east.samples[1], { rows: [], n: 0 })
  assert.equal(west.samples[1].median, 8)
})

test('paired and independent samples keep both measurements from each filtered row', () => {
  const paired = plots(0, 1, 'Paired values', 'pairedT')
  assert.deepEqual(paired.east.y, [3, 7, 1, 4])
  assert.deepEqual(paired.east.yDomain, [1, 10])
  const independent = plots(0, 1, 'Box plot', 'twoT')
  assert.deepEqual(
    independent.east.samples.map((s) => s.mean),
    [5, 2.5],
  )
})

test('heatmaps and bars share category order, counts and color intensity across panels', () => {
  const { all, east, west } = plots(2, 3, 'Heatmap')
  assert.equal(east.maxCount, 2)
  assert.deepEqual(east.rowLabels, west.rowLabels)
  assert.deepEqual(
    east.cells.map((c) => c.n),
    [1, 1, 0, 0],
  )
  const bars = plots(2, 3, 'Bar chart')
  assert.deepEqual(bars.east.yDomain, [0, 3])
  for (const [i, cell] of all.cells.entries()) {
    assert.equal(cell.n, east.cells[i].n + west.cells[i].n)
    assert.equal(bars.east.marks[i].height, east.cells[i].n)
    assert.equal(bars.west.marks[i].height, west.cells[i].n)
  }
})

test('percentages use local denominators and allow a panel to reach 100%', () => {
  const single = plots(-1, 2, 'Relative frequency')
  assert.deepEqual(single.east.xDomain, [0, 100])
  assert.deepEqual(
    single.east.marks.map((m) => m.height),
    [100, 0],
  )
  assert.deepEqual(
    single.west.marks.map((m) => m.height),
    [25, 75],
  )
  const { east, west } = plots(2, 3, 'Relative frequency', 'twoProp')
  assert.deepEqual(
    east.marks.map((m) => m.height),
    [50, 50, 0, 0],
  )
  assert.equal(east.marks[1].base, 50)
  assert.equal(west.marks[0].height, 100)
})

test('scatter centers are local while colors, model bands and diagnostic coordinates stay pooled', () => {
  const { east, all } = plots(0, 1, 'Scatterplot')
  assert.deepEqual(east.center, [2.5, 5])
  assert.deepEqual(east.legend, ['A', 'B'])
  assert.deepEqual(east.xDomain, all.xDomain)
  const model = plots(0, 1, 'Scatterplot', 'regression')
  assert.equal(model.east.predictorStats.mean, 3.5)
  for (const type of ['Residual plot', 'Fitted vs. observed']) {
    const { a, east } = plots(0, 1, type, 'regression')
    const y = type === 'Residual plot' ? a.r.residuals : a.y
    assert.deepEqual(east.x, [a.r.fitted[0], a.r.fitted[3]])
    assert.deepEqual(east.y, [y[0], y[3]])
  }
})

test('point encodings use the same scales in every panel, retaining missing values and the pooled fit', () => {
  const sample = parseCSV('x,y,area,site,group\n1,2,,North,A\n2,5,1,,A\n4,7,10,South,B\n5,10,4,North,B')
  const indices = filterIndices(sample, [])
  const config = studyFor(sample, plotFor(sample, { x: 0, y: 1 }), 'regression')
  const plain = analyze(sample, config, indices)
  const styled = analyze(
    sample,
    { ...config, color: 3, shape: 3, size: 2, facets: { row: 4, col: -1 } },
    indices,
  )
  assert.deepEqual(styled.r, plain.r)
  assert.equal(styled.r.n, 4)
  const global = plotData(styled, 'Scatterplot')
  const { cells } = partition(sample, styled.points, styled.c.facets)
  for (const positions of cells.values()) {
    const panel = facetPlotData(styled, global, positions)
    assert.equal(panel.scales, global.scales)
  }
  for (const scale of Object.values(global.scales)) {
    assert.ok(scale.entries.some((entry) => entry.label === 'Missing'))
  }
})
