import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV, toCSV } from '../src/data.js'
import { analyze, analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { plotFor, studyFor } from '../src/axes.js'
import { facetPage, partition } from '../src/facets.js'
import { plotData } from '../src/plotData.js'
import { plotCode } from '../src/plotCode.js'
import { plotRecipe } from '../src/plotRecipe.js'
import { pythonRecipe } from '../src/pythonRecipe.js'
import { rRecipe } from '../src/rRecipe.js'
import { toggleStatistic } from '../src/statistics.js'
import { plotlyFigure } from '../src/plotlyFigure.js'

const data = parseCSV(`Before (s),After (s),Group,Code,Area,Private
102,209,A,001,9,excluded
10,25,A,001,0,hidden
9,10,B,002,-1,hidden
8,9,B,002,,hidden
7,3,,002,1,hidden
3,2,None,003,4,hidden
2,,A,001,2,hidden`)
const kept = filterIndices(data, [{ index: 0, op: 'lt', value: 100 }])
function build(x, y, type, options = {}, method, page = 0, guide) {
  const initial = plotFor(data, { x, y })
  const c = { ...(method ? studyFor(data, initial, method) : initial), ...options, reps: 100 }
  return render(analyze(data, c, kept), type, page, guide)
}

function render(a, type, page, guide) {
  const { data, c } = a
  assert.ifError(a.error)
  const d = plotData(a, type)
  const facets = c.facets
  const active = d.reference == null && (facets.col >= 0 || facets.row >= 0)
  const grid = partition(data, a.points, facets)
  const gridState = {
    active,
    grid,
    facets,
    cols: facetPage(grid.cols.length, 2, page),
    rows: facetPage(grid.rows.length, 3),
  }
  const recipe = plotRecipe(a, d, gridState, guide)
  return { a, d, gridState, recipe, frame: recipe.frame, script: pythonRecipe(recipe) }
}

const grouped = parseCSV(`X,Y,Region,Symbol,Year,Panel,Hidden
1,1,East,001,2022,U,private
2,2,East,001,2023,U,private
3,3,East,001,2024,U,private
1,5,East,002,2022,U,private
2,3,East,002,2023,U,private
2,9,West,001,2023,V,private
3,10,West,001,2024,V,private
4,11,West,001,2024,V,private
5,13,,001,2024,V,private
6,,Missing,001,2024,V,private`)

function splitPlot(x, y, type, options, guide, method) {
  const initial = plotFor(grouped, { x, y })
  const c = { ...(method ? studyFor(grouped, initial, method) : initial), ...options }
  return render(analyzeWorkspace(grouped, c, filterIndices(grouped, [])), type, 0, guide)
}

test('categorical facets, color and shape fit a line per observed combination', () => {
  const { script, frame, recipe, a } = splitPlot(
    0,
    1,
    'Scatterplot',
    {
      line: true,
      color: 2,
      shape: 3,
      facets: { row: 5, col: 2 },
    },
    'meanX',
  )
  assert.equal(a.fit, undefined)
  assert.deepEqual(recipe.groups, ['Panel', 'Region', 'Symbol'])
  assert.equal(frame.columns.filter(({ name }) => name === 'Region').length, 1)
  assert.match(script, /trendline="ols"/)
  assert.doesNotMatch(script, /trendline_scope|df\["X"\]\.mean/)
  assert.match(script, /df\.groupby\(\["Panel","Region","Symbol"\]\)/)
  assert.match(script, /group\["X"\]\.mean\(\)/)
  assert.match(script, /row=rows\.index/)
  assert.match(script, /col=cols\.index/)
  const r = rRecipe(recipe)
  assert.match(r, /geom_smooth\(\s*aes\(color = Region, linetype = Symbol\)/)
  assert.match(r, /facet_grid\(Panel ~ Region\)/)
  assert.match(r, /aggregate\([\s\S]*"Panel", "Region", "Symbol"/)
  assert.doesNotMatch(r, /fit <- lm|mean\(df/)
})

test('histograms retain the grouping keys, explicit missing labels, and grouped medians', () => {
  const { script, frame, recipe } = splitPlot(
    -1,
    1,
    'Histogram',
    { color: 2, facets: { row: -1, col: 3 } },
    'median',
  )
  assert.deepEqual(
    frame.columns.map(({ name }) => name),
    ['Y', 'Region', 'Symbol'],
  )
  assert.ok(frame.rows.some((values) => values.includes('Missing (2)')))
  assert.doesNotMatch(toCSV(frame), /private/)
  assert.match(script, /group\["Y"\]\.median\(\)/)
  assert.match(script, /fig\.add_hline/)
  assert.match(rRecipe(recipe), /aggregate\([\s\S]*"Symbol", "Region"[\s\S]*median/)
  const plain = splitPlot(0, -1, 'Histogram', { color: 2 })
  assert.doesNotMatch(plain.script, /groupby|add_vline/)
  assert.doesNotMatch(rRecipe(plain.recipe), /aggregate|geom_vline/)
})

test('mixed regression errors export only available estimates and never fit a pooled model', () => {
  const { script, frame, recipe, a } = splitPlot(
    0,
    1,
    'Scatterplot',
    { color: 2, shape: 3 },
    null,
    'regression',
  )
  const slope = frame.columns.findIndex(({ name }) => name === 'Slope')
  assert.ok(slope >= 0)
  assert.ok(Math.abs(frame.rows[0][slope] - 1) < 1e-12)
  assert.equal(frame.rows[3][slope], null)
  assert.match(script, /if pd\.notna\(first\["Slope"\]\)/)
  assert.doesNotMatch(script, /trendline/)
  assert.match(rRecipe(recipe), /geom_abline\([\s\S]*slope = Slope/)
  assert.doesNotMatch(rRecipe(recipe), /geom_smooth|lm\(/)
  const none = render(analyzeWorkspace(grouped, a.c, [0, 1, 3, 4]), 'Scatterplot', 0)
  assert.doesNotMatch(none.script, /trendline|add_scatter/)
  assert.doesNotMatch(rRecipe(none.recipe), /geom_smooth|geom_abline|lm\(/)
})

test('numeric facet pages use all rows of a categorical fit and quantitative colors never divide it', () => {
  const { recipe, frame, script } = splitPlot(
    0,
    1,
    'Scatterplot',
    {
      line: true,
      color: 1,
      shape: 3,
      facets: { row: 2, col: 4 },
    },
    'meanY',
  )
  assert.deepEqual(recipe.groups, ['Region', 'Symbol'])
  assert.ok(!frame.rows.some((row) => row.includes(2024)))
  const index = (label) => frame.columns.findIndex(({ name }) => name === label)
  assert.equal(frame.rows[0][index('mean of Y')], 2)
  assert.ok(Math.abs(frame.rows[0][index('Slope')] - 1) < 1e-12)
  assert.doesNotMatch(script, /trendline/)
  assert.doesNotMatch(rRecipe(recipe), /geom_smooth|lm\(/)
})

test('group means, dot plots and boxes include all category keys in the summary', () => {
  for (const type of ['Group means', 'Dot plot', 'Box plot']) {
    const { script, recipe } = splitPlot(5, 1, type, { color: 2, shape: 3 }, 'mean')
    assert.match(script, /df\.groupby\(\["Panel","Region","Symbol"\]/)
    assert.match(script, /groups\["Y"\]\.mean\(\)/)
    assert.match(rRecipe(recipe), /stat_summary\(\s*aes\(color = Region, shape = Symbol\)/)
  }
})

test('the fitted line follows the same request in the plot and both code exports', () => {
  let current = build(0, 1, 'Scatterplot')
  for (const [id, visible] of [
    ['correlation', false],
    ['slope', false],
    ['line', true],
    ['intercept', true],
    ['line', false],
    ['line', true],
    [undefined, false],
  ]) {
    const c = { ...current.a.c, ...toggleStatistic(current.a, id) }
    current = build(0, 1, 'Scatterplot', c)
    const { a, d, gridState, recipe, script } = current
    const figure = plotlyFigure({ a, d, gridState, width: 600, height: 300 })
    assert.equal(
      (figure.layout.shapes ?? []).some((shape) => shape.type === 'line'),
      visible,
    )
    assert.equal(script.includes('trendline="ols"'), visible)
    assert.equal(rRecipe(recipe).includes('geom_smooth('), visible)
  }
})

test('simple scatterplot uses pandas and Plotly Express with a matching, filtered CSV', () => {
  const { script, frame } = build(0, 1, 'Scatterplot')
  assert.match(script, /import pandas as pd\nimport plotly.express as px/)
  assert.ok(script.includes('df = pd.read_csv("plot-data.csv")'))
  assert.match(script, /px\.scatter\(\s*df,\s*x="Before \(s\)",\s*y="After \(s\)"\s*\)/)
  assert.match(script, /fig\.show\(\)\n$/)
  assert.doesNotMatch(script, /go\.|graph_objects|hovertemplate|customdata|102|209|25|hidden/)
  assert.deepEqual(frame.rows, [
    [10, 25],
    [9, 10],
    [8, 9],
    [7, 3],
    [3, 2],
  ])
  assert.deepEqual(parseCSV(toCSV(frame)).rows, frame.rows)
  assert.deepEqual(
    frame.columns.map((c) => c.name),
    ['Before (s)', 'After (s)'],
  )
  assert.doesNotMatch(toCSV(frame), /Private|hidden|excluded/)
})

test('scatterplot exports draw only the chosen axis means', () => {
  for (const guide of [null, 'meanX', 'meanY', 'center']) {
    const { recipe, script } = build(0, 1, 'Scatterplot', {}, null, 0, guide)
    const r = rRecipe(recipe)
    const x = guide === 'center' || guide === 'meanX'
    const y = guide === 'center' || guide === 'meanY'
    assert.equal(script.includes('fig.add_vline('), x)
    assert.equal(script.includes('fig.add_hline('), y)
    assert.equal(script.includes('df["Before (s)"].mean()'), x)
    assert.equal(script.includes('df["After (s)"].mean()'), y)
    assert.equal(r.includes('geom_vline('), x)
    assert.equal(r.includes('geom_hline('), y)
    assert.equal(r.includes('mean(df[["Before (s)"]])'), x)
    assert.equal(r.includes('mean(df[["After (s)"]])'), y)
  }
})

test('axes, facets and aesthetics use the actual column names with valid size and category values', () => {
  const { script, frame, recipe } = build(1, 0, 'Scatterplot', {
    line: true,
    color: 2,
    shape: 3,
    size: 4,
    facets: { col: 3, row: 2 },
  })
  assert.ok(script.includes('symbol="Code"'))
  assert.ok(script.includes('facet_col="Code"'))
  assert.ok(script.includes('facet_row="Group"'))
  assert.ok(script.includes('color="Group"'))
  assert.ok(script.includes('trendline_scope="overall"'))
  assert.ok(script.includes('"Code": str'))
  assert.equal(recipe.x, 'After (s)')
  assert.equal(recipe.y, 'Before (s)')
  assert.equal(frame.columns.filter((c) => c.name === 'Code').length, 1)
  const area = frame.columns.findIndex((c) => c.name === recipe.size)
  assert.ok(frame.rows.every((row) => row[area] > 0))
  assert.ok(frame.rows.some((row) => row.includes('Missing')))
  assert.ok(!frame.rows.some((row) => row.includes('003')))
  const second = build(1, 0, 'Scatterplot', { color: 2, facets: { col: 3, row: -1 } }, null, 1)
  assert.ok(second.script.includes('keep_default_na=False'))
  assert.equal(second.frame.rows.length, 1)
  assert.ok(second.frame.rows[0].includes('003'))
})

test('distributions, boxes, counts and comparisons preserve physical axis placement', () => {
  const hist = build(-1, 1, 'Histogram', { bins: 4 }, null, 0, 'median')
  assert.match(hist.script, /px\.histogram\(/)
  assert.ok(hist.script.includes('y="After (s)"'))
  assert.match(hist.script, /nbins=4/)
  assert.ok(hist.script.includes('fig.add_hline('))
  assert.ok(hist.script.includes('.median()'))
  const box = build(0, 2, 'Box plot')
  assert.match(box.script, /px\.box\(/)
  assert.ok(box.script.includes('orientation="h"'))
  assert.ok(build(2, 0, 'Dot plot').script.includes('px.strip('))
  assert.ok(build(2, 0, 'Group means').script.includes('df.groupby('))
  assert.ok(build(2, 3, 'Heatmap').script.includes('px.density_heatmap('))
  const two = build(2, 3, 'Relative frequency')
  assert.ok(two.script.includes('barnorm="percent"'))
  assert.ok(two.script.includes('color="Code"'))
  assert.ok(build(-1, 2, 'Relative frequency').script.includes('histnorm="percent"'))
})

test('derived data frames retain the calculated values and only the relevant columns', () => {
  const residual = build(0, 1, 'Residual plot', {}, 'regression')
  assert.deepEqual(
    residual.frame.rows.map((r) => r[1]),
    residual.a.fit.residuals,
  )
  assert.match(residual.script, /fig\.add_hline\(y=0/)
  const pairs = build(0, 1, 'Paired values', {}, 'pairedT')
  assert.ok(pairs.script.includes('line_group="Pair"'))
  assert.equal(pairs.frame.rows.length, 10)
  assert.deepEqual(pairs.frame.rows.slice(0, 2), [
    [2, 'After (s)', 25],
    [2, 'Before (s)', 10],
  ])
  const differences = build(0, 1, 'Differences', {}, 'pairedT')
  assert.deepEqual(differences.frame.rows, [[15], [1], [1], [-4], [-1]])
  const simulation = build(
    0,
    -1,
    'Bootstrap distribution',
    { color: 2, facets: { col: 2, row: -1 } },
    'bootstrap',
  )
  assert.deepEqual(simulation.frame.rows.flat(), simulation.a.r.simulated)
  assert.doesNotMatch(simulation.script, /facet_col|color=/)
})

test('user-controlled header text remains literal in pandas and the CSV', () => {
  const original = data.columns[0].name
  try {
    data.columns[0].name = '=X"\nprint("oops")\u2028'
    const { script, recipe, frame } = build(0, 1, 'Scatterplot')
    assert.doesNotMatch(script, /^print\("oops"\)|\u2028/m)
    assert.ok(script.includes('\\nprint(\\"oops\\")\\u2028"'))
    assert.ok(toCSV(frame).startsWith('"Column =X'))
    assert.equal(frame.columns[0].name, recipe.x)
  } finally {
    data.columns[0].name = original
  }
})

test('a column called .data cannot shadow the ggplot2 data pronoun', () => {
  const original = data.columns[0].name
  try {
    data.columns[0].name = '.data'
    const { recipe, frame } = build(0, 1, 'Scatterplot')
    assert.equal(frame.columns[0].name, '.data (2)')
    assert.ok(rRecipe(recipe).includes('x = .data[[".data (2)"]]'))
  } finally {
    data.columns[0].name = original
  }
})

test('grouped and overlaid plots agree across Plotly, exact code and both short recipes', () => {
  for (const type of ['Histogram', 'Bar chart', 'Relative frequency']) {
    const histogram = type === 'Histogram'
    const variable = histogram ? 0 : 3
    const mode = histogram ? 'overlay' : 'group'
    for (const horizontal of [false, true]) {
      const { a, d, gridState, recipe, frame, script } = splitPlot(
        horizontal ? -1 : variable,
        horizontal ? variable : -1,
        type,
        { color: 2, facets: { row: -1, col: 5 } },
      )
      const figure = plotlyFigure({ a, d, gridState, width: 780, height: 430 })
      assert.equal(figure.layout.barmode, mode)
      assert.ok(
        figure.data.every(
          (trace) => trace.type === 'bar' && trace.orientation === (horizontal ? 'h' : 'v'),
        ),
      )
      assert.equal(figure.data.length, 2 * d.scales.color.entries.length)
      assert.deepEqual(
        figure.data.filter((t) => t.xaxis === 'x').map((t) => t.name),
        figure.data.filter((t) => t.xaxis === 'x2').map((t) => t.name),
      )
      assert.equal(figure.mappings.color, 'Region')
      assert.equal(frame.rows.length, grouped.rows.length)
      assert.match(toCSV(frame), /Region/)
      assert.doesNotMatch(toCSV(frame), /Hidden|private/)
      assert.match(script, /color="Region"/)
      assert.ok(script.includes('barmode="' + mode + '"'))
      assert.match(script, /facet_col="Panel"/)
      const exact = plotCode(figure)
      assert.equal(exact.split('go.Bar(').length - 1, figure.data.length)
      assert.ok(exact.includes('"barmode": "' + mode + '"'))
      const r = rRecipe(recipe)
      assert.match(r, /fill = Region/)
      if (histogram) {
        assert.match(script, /opacity=0.55/)
        assert.match(r, /position = "identity"/)
        assert.match(r, /alpha = 0.55/)
      } else {
        assert.match(r, /position = "dodge"/)
        if (type === 'Relative frequency') {
          assert.match(script, /histnorm="percent"/)
          assert.match(r, /after_stat\(prop\), group = Region/)
        }
      }
    }
  }
})

test('a third color splits joint categories and a reused color keeps the other axis', () => {
  for (const color of [2, 3, 5]) {
    const { d, a, recipe } = splitPlot(2, 3, 'Bar chart', { color })
    assert.equal(
      d.marks.reduce((sum, m) => sum + m.n, 0),
      a.points.length,
    )
    assert.equal(recipe.x, color === 2 ? 'Symbol' : color === 3 ? 'Region' : 'Region · Symbol')
    assert.equal(recipe.color, grouped.columns[color].name)
    assert.equal(recipe.stacked, false)
    assert.equal(recipe.frame.rows.length, a.points.length)
  }
})

test('displayed colors and exported analysis groups keep distinct labels for missing and rare categories', () => {
  const { d, frame } = splitPlot(-1, 1, 'Histogram', { color: 2 })
  assert.deepEqual(
    d.histograms.map((t) => t.label),
    ['East', 'West', 'Missing (2)'],
  )
  assert.ok(frame.rows.some((row) => row[1] === 'Missing (2)'))
  const many = parseCSV(
    'X,Outcome,Color\n' +
      [...'ABCDEFGHIJ'].map((v, i) => [i, i % 2 ? 'A' : 'B', v].join(',')).join('\n'),
  )
  for (const [x, type] of [
    [0, 'Histogram'],
    [1, 'Bar chart'],
  ]) {
    const c = plotFor(many, { x, y: -1 }, { color: 2 })
    const a = analyzeWorkspace(many, c, filterIndices(many, []))
    const { d, recipe } = render(a, type, 0)
    const groups = d.histograms ?? d.barGroups
    assert.equal(groups.length, 8)
    assert.equal(a.strata.entries.length, 10)
    const last = groups.at(-1)
    assert.equal(last.label, 'Other (3 categories)')
    assert.equal(
      (last.bins ?? last.marks).reduce((n, item) => n + item.n, 0),
      3,
    )
    const colorIndex = recipe.frame.columns.findIndex((col) => col.name === recipe.color)
    assert.equal(recipe.frame.rows.filter((row) => row[colorIndex] === last.label).length, 3)
    assert.deepEqual(recipe.groups, ['Color'])
  }
})
