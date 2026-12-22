import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeWorkspace, filterIndices, summary } from '../src/analysis.js'
import { plotFor, mapping } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { facetPage, partition } from '../src/facets.js'
import { checked, plotGuide, toggleMeasures, toggleStatistic } from '../src/statistics.js'
import { sampleTables, summarySelection } from '../src/summaryTables.js'
import { resultCSV } from '../src/analysisTables.js'
import { plotData } from '../src/plotData.js'
import { plotlyFigure, standaloneFigure } from '../src/plotlyFigure.js'
import { intervalTable, intervalTarget, sameEstimate } from '../src/intervals.js'
import { plotCode } from '../src/plotCode.js'
import { plotRecipe } from '../src/plotRecipe.js'
import { pythonRecipe } from '../src/pythonRecipe.js'
import { rRecipe } from '../src/rRecipe.js'

const data = parseCSV(
  'Site,Score,Time,Sex,Year\nA,1,4,F,1\nA,2,5,M,1\nA,3,6,M,2\nA,4,8,F,2\nA,100,,F,2\nB,8,7,M,1\n,,50,F,1',
)
const rows = filterIndices(data, [])
const choices = [
  ['meanSd', 'Mean and standard deviation'],
  ['fiveNumber', 'Five-number summary'],
]
const mean = { scope: 'axes', ...toggleMeasures({ keys: [] }, 'meanSd') }
const five = { scope: 'axes', ...toggleMeasures({ keys: [] }, 'fiveNumber') }
const both = { scope: 'axes', ...toggleMeasures(mean, 'fiveNumber') }

function analyze(x, y, options = {}, indices = rows) {
  const c = { ...plotFor(data, { x, y }), ...options }
  const a = analyzeWorkspace(data, c, indices)
  if (x >= 0 || y >= 0) assert.ifError(a.error)
  return a
}
function toggle(a, id) {
  return analyzeWorkspace(data, { ...a.c, ...toggleStatistic(a, id) }, a.indices)
}
function draw(a, type = mapping(data, a.c.axes).plot) {
  const facets = a.c.facets
  const grid = partition(data, a.points, facets)
  const gridState = {
    facets,
    grid,
    active: facets.col >= 0 || facets.row >= 0,
    cols: facetPage(grid.cols.length, 3),
    rows: facetPage(grid.rows.length, 3),
  }
  const d = plotData(a, type)
  const guide = plotGuide(a)
  const figure = plotlyFigure({ a, d, gridState, guide, width: 660, height: 355 })
  const recipe = plotRecipe(a, d, gridState, guide)
  const boxes = figure.data.filter((t) => t.type === 'box')
  const bars = figure.data.filter((t) => t.error_x || t.error_y)
  return { d, figure, recipe, boxes, bars }
}

test('the same two quantitative choices are available before plotting, on either axis and by group', () => {
  for (const [x, y] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [0, 1],
    [1, 0],
    [1, 2],
  ]) {
    const a = analyze(x, y)
    const { pair, individual, picked } = summarySelection(a)
    assert.equal(picked, 0)
    assert.deepEqual(individual.sections.find(([name]) => name === 'Quantitative')[1], choices)
    if (a.method === 'grouped') {
      assert.deepEqual(pair.sections.find(([name]) => name === 'By group')[1], choices)
      assert.equal(mapping(data, { x, y }).plot, 'Dot plot')
    }
    if (a.r) {
      const { boxes, bars } = draw(a)
      assert.deepEqual(boxes, [])
      assert.deepEqual(bars, [])
    }
  }
  assert.ok(
    !summarySelection(analyze(0, -1)).individual.sections.some(
      ([section]) => section === 'Quantitative',
    ),
  )
})

test('a plotted mean opens the same estimate as its table cell, including across rotated axes', () => {
  for (const [x, y] of [
    [1, -1],
    [-1, 1],
    [1, 2],
    [2, 1],
    [0, 1],
    [1, 0],
  ]) {
    const a = analyze(x, y, { individual: both, statistics: x === 0 || y === 0 ? mean.keys : [] })
    const { figure, d, boxes } = draw(a)
    const targets = figure.data.flatMap((trace) => trace.meta?.estimate ?? [])
    const tables = sampleTables(a, rows)
    assert.ok(targets.length > 0)
    assert.ok(boxes.every((trace) => !trace.meta?.estimate))
    for (const target of targets) {
      const table = tables.find((t) => Boolean(t.individual) === Boolean(target.individual))
      const i = table.keys.indexOf('mean')
      const row = table.rows.find((r) => sameEstimate(intervalTarget(a, table, i, r), target))
      assert.ok(row)
      assert.equal(intervalTable(a, target).rows[0][0], row[i])
    }
    const portable = standaloneFigure(figure, d)
    assert.ok(portable.data.every((trace) => !trace.meta?.estimate))
    assert.ok(figure.data.some((trace) => trace.meta?.estimate))
  }
})

test('a mean clicked within a facet places that stratum first and includes the remaining strata', () => {
  const a = analyze(0, 1, { statistics: mean.keys, facets: { col: 3, row: -1 } })
  const { figure } = draw(a)
  const target = figure.data
    .map((t) => t.meta?.estimate)
    .find((t) => t?.group === 'A' && t.focus[0] === 'M')
  assert.ok(target)
  const output = intervalTable(a, target)
  assert.equal(output.rows.length, 2)
  assert.deepEqual(output.rows[0].slice(0, 2), ['M', 2.5])
  assert.deepEqual(output.rows[1].slice(0, 2), ['F', 35])
})

test('grouped summaries toggle independently and stay visible when another heading is focused', () => {
  for (const [x, y, axis] of [
    [0, 1, 'y'],
    [1, 0, 'x'],
  ]) {
    const a = toggle(analyze(x, y), 'meanSd')
    const first = draw(a)
    assert.equal(first.boxes.length, 0)
    assert.equal(first.bars.length, 1)
    assert.deepEqual(first.bars[0][axis], [22])
    assert.deepEqual(first.bars[0]['error_' + axis].array, [summary([1, 2, 3, 4, 100]).sd])
    assert.deepEqual(sampleTables(a, rows)[0].keys, [null, 'mean', 'sd', null])
    assert.ok(
      first.figure.data.some((t) => t[axis]?.[0] === 8 && !t.customdata && !t.error_y && !t.error_x),
    )
    const b = toggle(a, 'fiveNumber')
    const { boxes, bars, figure } = draw(b)
    assert.equal(boxes.length, 2)
    assert.equal(bars.length, 1)
    assert.equal(plotGuide(b), null)
    const full = sampleTables(b, rows)[0]
    assert.equal(full.rows[0][full.keys.indexOf('max')], 100)
    assert.equal(full.rows[1][full.keys.indexOf('sd')], null)
    assert.deepEqual(
      parseCSV(resultCSV(full)).columns.map((c) => c.name),
      full.headers,
    )
    assert.deepEqual(
      ['lowerfence', 'q1', 'median', 'q3', 'upperfence'].map((k) => boxes[0][k][0]),
      [1, 2, 3, 4, 100],
    )
    assert.equal(boxes[0].orientation, axis === 'x' ? 'h' : 'v')
    assert.equal(figure.data.flatMap((t) => t.customdata ?? []).length, 6)
    const onlyFive = toggle(b, 'meanSd')
    assert.equal(draw(onlyFive).bars.length, 0)
    assert.equal(draw(onlyFive).boxes.length, 2)
    const none = toggle(onlyFive, 'fiveNumber')
    assert.deepEqual(none.c.statistics, [])
    assert.equal(draw(none).boxes.length, 0)
    assert.equal(draw(none).bars.length, 0)
  }
})

test('the individual menu toggles each set atomically, including its comparison statistic', () => {
  assert.equal(mean.active, 'mean')
  assert.equal(five.active, 'median')
  assert.ok(checked(both.keys, 'meanSd') && checked(both.keys, 'fiveNumber'))
  assert.deepEqual(toggleMeasures(both, 'meanSd').keys, five.keys)
  assert.deepEqual(toggleMeasures(both, 'fiveNumber').keys, mean.keys)
  const a = analyze(0, 1, { statistics: both.keys, compare: 'median' })
  assert.equal(toggle(a, 'fiveNumber').c.compare, null)
  assert.equal(toggle(a, 'meanSd').c.compare, 'median')
})

test('histograms retain all bins and share the measurement scale with the selected summaries', () => {
  for (const [x, y, axis] of [
    [1, -1, 'x'],
    [-1, 1, 'y'],
  ]) {
    const other = axis === 'x' ? 'y' : 'x'
    const base = draw(analyze(x, y))
    for (const individual of [mean, five, both]) {
      const a = analyze(x, y, { individual })
      const { figure, d, boxes, bars } = draw(a)
      assert.deepEqual(d.bins, base.d.bins)
      assert.equal(boxes.length, individual === mean ? 0 : 1)
      assert.equal(bars.length, individual === five ? 0 : 1)
      for (const mark of [...boxes, ...bars]) {
        assert.equal(mark[axis + 'axis'], axis)
        assert.equal(mark[other + 'axis'], other + '2')
      }
      assert.ok(figure.layout[other + 'axis'].domain[1] < figure.layout[other + 'axis2'].domain[0])
      assert.equal(figure.layout[other + 'axis2'].visible, false)
      const dot = draw(a, 'Dot plot')
      assert.equal(dot.boxes.length, boxes.length)
      assert.equal(dot.bars.length, bars.length)
    }
    const two = draw(analyze(x, y, { individual: mean }, [0, 4]))
    const [low, high] = two.figure.layout[axis + 'axis'].range
    const sd = two.bars[0]['error_' + axis].array[0]
    assert.ok(low < 50.5 - sd && high > 50.5 + sd)
  }
})

test('individual summaries on a scatterplot use available values for each axis, including unmatched rows', () => {
  const a = analyze(1, 2, { individual: both, statistics: ['correlation'] })
  const { bars, boxes, recipe } = draw(a)
  assert.equal(a.r.n, 5)
  assert.deepEqual(
    boxes.map((t) => t.upperfence[0]),
    [100, 50],
  )
  assert.deepEqual(bars[0].x, [118 / 6])
  assert.deepEqual(bars[1].y, [80 / 6])
  assert.ok(recipe.summaries.every((layer) => layer.fields))
  assert.match(pythonRecipe(recipe), /mean of Score/)
  assert.match(rRecipe(recipe), /max of Time/)
  const onlyY = draw(analyze(1, 2, { individual: { ...both, scope: 2 } }))
  assert.equal(onlyY.boxes.length, 1)
  assert.equal(onlyY.boxes[0].orientation, 'v')
  assert.equal(onlyY.bars.length, 1)
  assert.ok(onlyY.bars[0].error_y)
  const offAxis = draw(analyze(1, 2, { individual: { ...both, scope: 4 } }))
  assert.equal(offAxis.boxes.length, 0)
  assert.equal(offAxis.bars.length, 0)
})

test('facets and colors use the same analysis groups as the table', () => {
  const a = analyze(1, -1, { individual: both, facets: { col: 0, row: -1 }, color: 3 })
  const { boxes, bars } = draw(a)
  assert.deepEqual(
    boxes.map((t) => t.upperfence[0]),
    [100, 3, 8],
  )
  assert.equal(bars.length, 2)
  assert.notEqual(bars[0].marker.color, bars[1].marker.color)
  assert.equal(boxes[0].xaxis, 'x')
  assert.equal(boxes[2].xaxis, 'x2')
  const byYear = draw(analyze(0, 1, { statistics: both.keys, facets: { col: 4, row: -1 } }))
  assert.deepEqual(
    byYear.boxes.map((b) => b.upperfence[0]),
    [100, 8, 100],
  )
  assert.deepEqual(
    byYear.bars.map((t) => t.y[0]),
    [22, 22],
  )
})

test('short recipes and the exact Plotly export include only requested summary marks', () => {
  for (const individual of [mean, five, both]) {
    const { recipe, figure } = draw(analyze(0, 1, { statistics: individual.keys }, rows.slice(0, 5)))
    const exact = plotCode(figure),
      py = pythonRecipe(recipe),
      r = rRecipe(recipe)
    assert.equal(py.includes('fig.add_box('), individual !== mean)
    assert.equal(py.includes('error_y='), individual !== five)
    assert.equal(exact.includes('go.Box('), individual !== mean)
    assert.equal(exact.includes('error_y='), individual !== five)
    assert.equal(r.includes('coef = Inf'), individual !== mean)
    assert.equal(r.includes('mean(v) - sd(v)'), individual !== five)
  }
})

test('a singleton group exports explicit quartiles without an undefined whisker calculation', () => {
  const { recipe } = draw(analyze(0, 1, { statistics: both.keys }))
  assert.match(rRecipe(recipe), /stat = "identity"/)
  assert.doesNotMatch(rRecipe(recipe), /coef = Inf/)
  assert.match(pythonRecipe(recipe), /upperfence=s\["max of Score"\]/)
})
