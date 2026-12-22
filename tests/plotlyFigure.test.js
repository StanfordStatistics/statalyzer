import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV } from '../src/data.js'
import { plotFor, studyFor } from '../src/axes.js'
import { analyze, analyzeWorkspace } from '../src/analysis.js'
import { predict } from '../src/inference.js'
import { partition, facetPage } from '../src/facets.js'
import { plotData } from '../src/plotData.js'
import { plotlyFigure, standaloneFigure } from '../src/plotlyFigure.js'
import { plotCode } from '../src/plotCode.js'

const data = parseCSV(
  'X,Y,Group,Visit,Private\n8,10,C,1,hidden\n1,2,A,1,hidden\n2,3,A,2,hidden\n3,8,B,1,hidden\n7,13,B,2,hidden\n6,14,C,2,hidden',
)
const indices = [1, 2, 3, 4, 5]

function draw({ options = {}, type = 'Scatterplot', axes = { x: 0, y: 1 }, page = 0, guide } = {}) {
  const c = { ...plotFor(data, axes), ...options }
  const a = analyze(data, c, indices)
  const d = plotData(a, type)
  const { facets } = c
  const active = facets.col >= 0 || facets.row >= 0
  const grid = partition(data, a.points, facets)
  const gridState = {
    active,
    grid,
    facets,
    cols: facetPage(grid.cols.length, 2, page),
    rows: facetPage(grid.rows.length, 3),
  }
  const figure = plotlyFigure({ a, d, width: 580, height: 330, gridState, guide })
  const portable = standaloneFigure(figure, d)
  assert.deepEqual(JSON.parse(JSON.stringify(portable)), portable)
  return { figure, portable }
}

test('plotted vectors, full column names and filters carry into the exact Python script', () => {
  const { figure, portable } = draw({ options: { color: 2, shape: 2, size: 0 } })
  assert.equal(figure.layout.xaxis.title.text, 'X')
  assert.equal(figure.layout.yaxis.title.text, 'Y')
  assert.deepEqual(portable.data, figure.data)
  assert.deepEqual(portable.data[0].customdata, indices)
  assert.equal(
    portable.layout.height - portable.layout.margin.t,
    figure.layout.height - figure.layout.margin.t,
  )
  assert.ok(portable.layout.annotations.some((item) => item.text.includes('Shape · Group')))
  const script = plotCode(portable)
  assert.match(script, /# Color = "Group"/)
  assert.match(script, /# Size = "X"/)
  assert.doesNotMatch(script, /hidden|Private/)
})

test('facet pages share scales and export only the visible panel data with correctly scoped guides', () => {
  const options = { facets: { row: 3, col: 2 } }
  const first = draw({ options, guide: 'center' }).portable
  assert.equal(first.layout.xaxis4.anchor, 'y4')
  assert.deepEqual(first.layout.yaxis4.range, first.layout.yaxis.range)
  assert.ok(first.layout.shapes.some((s) => s.xref === 'x4' && s.yref === 'y4'))
  assert.deepEqual(
    first.data.flatMap((t) => t.customdata ?? []),
    [1, 3, 2, 4],
  )
  const next = draw({ options, page: 1 }).portable
  assert.deepEqual(next.layout.xaxis.range, first.layout.xaxis.range)
  assert.deepEqual(
    next.data.flatMap((t) => t.customdata ?? []),
    [5],
  )
  assert.equal(next.data[1].yaxis, 'y2')
  assert.ok(next.layout.annotations.some((item) => item.text === 'No data'))
  assert.ok(next.layout.annotations.some((item) => item.name === 'row' && item.text === 'Visit'))
  assert.ok(next.layout.annotations.some((item) => item.name === 'col' && item.text === 'Group'))
})

test('plain and rotated distributions preserve count labels, guide positions and rebinning', () => {
  for (const horizontal of [true, false]) {
    const axes = horizontal ? { x: -1, y: 0 } : { x: 0, y: -1 }
    for (const bins of [2, 4]) {
      const { portable } = draw({ axes, options: { bins }, type: 'Histogram', guide: 'median' })
      const count = horizontal ? 'x' : 'y'
      assert.equal(portable.layout[count + 'axis'].title.text, 'Count')
      assert.equal(portable.data[0][count].length, bins)
      assert.equal(portable.layout.shapes[0][horizontal ? 'y0' : 'x0'], 3)
    }
  }
})

test('regression lines and bands match each observed combination on its own axes', () => {
  const source = parseCSV(`X,Y,Arm,Site,Shape
1,1,A,North,Q
2,4,A,North,Q
3,3,A,North,Q
2,9,B,North,Q
3,7,B,North,Q
4,8,B,North,Q
1,0,A,North,S
2,4,A,North,S
4,6,A,North,S
1,9,A,South,Q
2,7,A,South,Q
3,4,A,South,Q
4,9,B,South,Q
4,8,B,South,Q
4,6,B,South,Q
5,1,,South,S
6,3,,South,S
7,2,,South,S`)
  const facets = { row: -1, col: 3 }
  const plot = plotFor(source, { x: 0, y: 1 }, { facets, color: 2, shape: 4 })
  const c = { ...studyFor(source, plot, 'regression'), band: true }
  const a = analyzeWorkspace(
    source,
    c,
    source.rows.map((_, i) => i),
  )
  const d = plotData(a, 'Scatterplot')
  const grid = partition(source, a.points, facets)
  const gridState = { active: true, grid, facets, cols: facetPage(2, 2), rows: facetPage(1, 3) }
  const figure = plotlyFigure({ a, d, width: 720, height: 420, gridState })
  const lines = figure.layout.shapes
  const bands = figure.data.filter((t) => t.fill === 'toself')
  // The constant-X group keeps all three points but has no fitted model.
  assert.equal(lines.length, 5)
  assert.equal(bands.length, 5)
  assert.deepEqual(
    figure.data.flatMap((t) => t.customdata ?? []),
    source.rows.map((_, i) => i),
  )
  assert.notEqual(lines[0].line.dash, lines[2].line.dash)
  assert.notEqual(lines[0].line.color, lines[1].line.color)
  for (const [i, row] of [0, 3, 6, 9, 15].entries()) {
    const { fit, x } = a.strata.entries[a.strata.byRow.get(row)].analysis
    const line = lines[i],
      band = bands[i]
    assert.equal(line.xref, row < 9 ? 'x' : 'x2')
    assert.equal(band.xaxis, line.xref)
    assert.equal(line.line.color, d.scales.color.get(row))
    assert.equal(band.fillcolor, line.line.color)
    assert.deepEqual([line.x0, line.x1], [Math.min(...x), Math.max(...x)])
    assert.equal(line.y1, fit.intercept + fit.slope * line.x1)
    const { ci } = predict(fit, [line.x0])
    assert.ok(Math.abs(band.y[0] - ci[1]) < 1e-10)
    assert.ok(Math.abs(band.y.at(-1) - ci[0]) < 1e-10)
  }
  assert.deepEqual(JSON.parse(JSON.stringify(figure)), figure)
})
