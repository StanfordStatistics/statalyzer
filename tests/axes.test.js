import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV } from '../src/data.js'
import { analyze, filterIndices } from '../src/analysis.js'
import {
  axesOf,
  hasAxis,
  mapping,
  place,
  plotFor,
  retypePlot,
  studyFor,
  visualRoles,
} from '../src/axes.js'
import { toggleColumnType } from '../src/column.js'

const sample = parseCSV(
  'Before,After,Site,Result,Age\n1,4,A,yes,22\n2,5,A,no,26\n3,8,B,yes,29\n4,7,B,no,20\n5,9,C,yes,21\n6,11,C,no,23',
)

function run(data, c, rows = filterIndices(data, [])) {
  const a = analyze(data, c, rows)
  assert.equal(a.error, undefined, c.method + ' — ' + a.error)
  return a
}

test('axis types determine the descriptive plot and statistical roles', () => {
  for (const [x, y, method, roleX, roleY, plot] of [
    [-1, -1, 'explore', -1, -1, ''],
    [0, -1, 'explore', -1, 0, 'Histogram'],
    [-1, 1, 'explore', -1, 1, 'Histogram'],
    [2, -1, 'explore', -1, 2, 'Bar chart'],
    [-1, 3, 'explore', -1, 3, 'Bar chart'],
    [0, 1, 'scatter', 0, 1, 'Scatterplot'],
    [2, 3, 'counts', 2, 3, 'Heatmap'],
    [2, 1, 'grouped', 2, 1, 'Dot plot'],
    [1, 2, 'grouped', 2, 1, 'Dot plot'],
  ]) {
    const axes = { x, y }
    assert.deepEqual(mapping(sample, axes), { method, x: roleX, y: roleY, plot })
    const c = plotFor(sample, axes)
    assert.deepEqual([c.method, c.x, c.y, c.test], [method, roleX, roleY, false])
    assert.deepEqual(axesOf(c), axes)
  }
})

test('placing a column moves or swaps it, and clearing an axis leaves the other intact', () => {
  const first = Object.freeze({ x: 0, y: -1 })
  const moved = place(first, 'y', 0)
  assert.deepEqual(moved, { x: -1, y: 0 })
  const both = place(moved, 'x', 2)
  assert.deepEqual(place(both, 'y', 2), { x: 0, y: 2 })
  assert.deepEqual(place(both, 'x', 0), { x: 0, y: 2 })
  assert.deepEqual(place(both, 'x', 1), { x: 1, y: 0 })
  assert.deepEqual(place(both, 'y', -1), { x: 2, y: -1 })
  assert.deepEqual(place(first, 'x', -1), { x: -1, y: -1 })
  assert.deepEqual(place(first, 'y', -1), first)
})

test('older notebook entries recover physical axes from their variable roles', () => {
  assert.deepEqual(axesOf({ x: -1, y: 1 }), { x: 1, y: -1 })
  assert.deepEqual(axesOf({ x: 2, y: 0 }), { x: 2, y: 0 })
  assert.equal(hasAxis({ x: -1, y: 0 }), true)
  assert.equal(hasAxis({ x: 0, y: 1, axes: { x: -1, y: -1 } }), false)
})

test('either single axis keeps categorical color and facets, clearing the last resets them', () => {
  const both = { x: 0, y: 1 }
  const roles = { color: 2, size: 4, shape: 3 }
  const facets = { row: 2, col: 3 }
  const initial = plotFor(sample, both, { ...roles, facets })
  for (const axis of ['x', 'y']) {
    const remaining = plotFor(sample, place(both, axis, -1), initial)
    assert.equal(hasAxis(remaining), true)
    assert.deepEqual(visualRoles(sample, remaining), { color: 2, size: -1, shape: -1 })
    assert.deepEqual(remaining.facets, facets)
    const blank = plotFor(sample, { x: -1, y: -1 }, remaining)
    assert.equal(hasAxis(blank), false)
    assert.deepEqual(blank.facets, { row: -1, col: -1 })
    assert.deepEqual([blank.color, blank.size, blank.shape], [-1, -1, -1])
    assert.deepEqual(plotFor(sample, both, blank), plotFor(sample, both))
  }
})

test('only point plots retain size, shape and quantitative color', () => {
  const roles = { color: 0, size: 1, shape: 2 }
  for (const type of ['Histogram', 'Bar chart', 'Relative frequency', 'Differences']) {
    assert.deepEqual(visualRoles(sample, roles, type), { color: -1, size: -1, shape: -1 })
    assert.deepEqual(visualRoles(sample, { ...roles, color: 2 }, type), {
      color: 2,
      size: -1,
      shape: -1,
    })
  }
  assert.deepEqual(visualRoles(sample, roles, 'Dot plot'), roles)
  const categorical = plotFor(sample, { x: 2, y: -1 }, { color: 3 })
  assert.equal(
    retypePlot(
      { ...sample, columns: sample.columns.map((c, i) => (i === 3 ? { ...c, type: 'number' } : c)) },
      categorical,
      3,
    ).color,
    -1,
  )
})

test('color accepts either type, size is quantitative and shape is categorical', () => {
  const roles = { color: 0, size: 1, shape: 2 }
  assert.deepEqual(visualRoles(sample, roles), roles)
  assert.deepEqual(visualRoles(sample, { color: 2, size: 3, shape: 0 }), {
    color: 2,
    size: -1,
    shape: -1,
  })
  assert.deepEqual(visualRoles(sample, { color: 22 }), { color: -1, size: -1, shape: -1 })
})

test('point assignments follow single and paired axes into inference without affecting results', () => {
  const roles = { color: 0, size: 4, shape: 2 }
  for (const [x, y, method] of [
    [0, -1, 'oneT'],
    [-1, 3, 'oneProp'],
    [0, 1, 'regression'],
    [3, 1, 'twoT'],
    [2, 3, 'chiSquare'],
  ]) {
    const axes = { x, y }
    const plot = plotFor(sample, axes, roles)
    const study = studyFor(sample, plot, method)
    for (const config of [plot, study]) {
      assert.deepEqual(
        [config.color, config.size, config.shape],
        x < 0 || y < 0 ? [-1, -1, -1] : [0, 4, 2],
      )
    }
    const unstyled = studyFor(sample, plotFor(sample, axes), method)
    assert.deepEqual(run(sample, study).r, run(sample, unstyled).r)
  }
})

test('resampling with just a color assignment opens a plot of the original data', () => {
  const alone = plotFor(sample, { x: 0, y: -1 }, { color: 2 })
  assert.equal(studyFor(sample, alone, 'bootstrap').plot, 'Histogram')
  const grouped = plotFor(sample, { x: 3, y: 1 }, { shape: 2 })
  assert.equal(studyFor(sample, grouped, 'permutation').plot, 'Dot plot')
})

test('plot changes and inference preserve facets while a fresh plot starts without them', () => {
  const axes = { x: 0, y: 1 }
  const facets = { row: 2, col: 3 }
  const initial = plotFor(sample, axes, { facets })
  const study = studyFor(sample, initial, 'regression')
  assert.deepEqual(study.facets, facets)
  assert.deepEqual(plotFor(sample, { x: 4, y: 1 }, study).facets, facets)
  assert.deepEqual(plotFor(sample, axes).facets, { row: -1, col: -1 })
  assert.deepEqual(studyFor(sample, { x: 0, y: 1 }, 'correlation').facets, { row: -1, col: -1 })
})

test('faceted resampling opens on a supported data plot and preserves the comparison', () => {
  const axes = { x: 0, y: -1 }
  const alone = plotFor(sample, axes, { facets: { row: -1, col: 3 } })
  assert.equal(studyFor(sample, alone, 'bootstrap').plot, 'Histogram')
  assert.equal(studyFor(sample, { ...alone, plot: 'Dot plot' }, 'bootstrap').plot, 'Dot plot')
  assert.equal(studyFor(sample, plotFor(sample, axes), 'bootstrap').plot, '')

  const groups = { x: 1, y: 2 }
  const selected = {
    ...plotFor(sample, groups, { facets: { row: 3, col: -1 } }),
    pair: ['C', 'A'],
    reverse: true,
  }
  for (const method of ['permutation', 'bootstrapDiff']) {
    for (const [plot, expected] of [
      ['', 'Dot plot'],
      ['Histogram', 'Dot plot'],
      ['Null distribution', 'Dot plot'],
      ['Group means', 'Dot plot'],
      ['Box plot', 'Dot plot'],
      ['Dot plot', 'Dot plot'],
    ]) {
      const next = studyFor(sample, { ...selected, plot }, method)
      assert.equal(next.plot, expected)
      assert.deepEqual(next.facets, selected.facets)
      assert.deepEqual(next.pair, selected.pair)
      assert.equal(next.reverse, true)
    }
    assert.equal(studyFor(sample, plotFor(sample, groups), method).plot, '')
  }
})

test('retyping an axis preserves placement and facets, remaps the plot and discards stale inference', () => {
  const axes = { x: 0, y: 1 }
  const facets = { row: 2, col: 3 }
  const regression = {
    ...studyFor(sample, plotFor(sample, axes, { facets, color: 2 }), 'regression'),
    extras: [4],
    test: true,
    nullValue: 2,
    plot: 'Residual plot',
  }
  const data = toggleColumnType(sample, 1)
  const grouped = retypePlot(data, regression, 1)
  assert.deepEqual(grouped, plotFor(data, axes, { facets, color: 2 }))
  assert.equal(grouped.method, 'grouped')
  assert.equal(grouped.x, 1)
  assert.equal(grouped.y, 0)
  assert.equal(run(data, grouped).r.pValue, undefined)
  const scatter = retypePlot(sample, grouped, 1)
  assert.deepEqual(scatter, plotFor(sample, axes, { facets, color: 2 }))
  assert.equal(scatter.method, 'scatter')
})

test('retyping an added predictor clears the model but retains valid color and facets', () => {
  const axes = { x: 0, y: 1 }
  const options = { color: 2, facets: { row: 3, col: -1 } }
  const plot = plotFor(sample, axes, options)
  const model = { ...studyFor(sample, plot, 'regression'), extras: [4], test: true }
  const data = toggleColumnType(sample, 4)
  assert.deepEqual(retypePlot(data, model, 4), plot)
  assert.equal(plotFor(data, axes, { color: 1 }).color, 1)
})

test('retyping a display-only column clears incompatible size or shape, including in exploration', () => {
  const data = toggleColumnType(sample, 4)
  const exploration = plotFor(
    data,
    { x: 0, y: 1 },
    { color: 4, shape: 4, size: 0, facets: { row: 4, col: 2 } },
  )
  const model = { ...studyFor(data, exploration, 'regression'), exploration, test: true }
  const compatible = { ...model, shape: 2, exploration: { ...exploration, shape: 2 } }
  assert.equal(retypePlot(sample, compatible, 4), compatible)
  const next = retypePlot(sample, model, 4)
  assert.deepEqual(next, { ...model, shape: -1, exploration: { ...exploration, shape: -1 } })
  assert.deepEqual(run(sample, next).r, run(data, model).r)
  const shapeOnlyInPlot = { ...model, shape: 2 }
  assert.deepEqual(retypePlot(sample, shapeOnlyInPlot, 4), { ...next, shape: 2 })
  assert.equal(model.exploration.shape, 4)
  const sized = { ...next, size: 4 }
  assert.deepEqual(retypePlot(data, sized, 4), { ...next, size: -1 })
})

test('either mixed axis order keeps the chosen measurement and all three groups until a pair is selected', () => {
  for (const axes of [
    { x: 1, y: 2 },
    { x: 2, y: 1 },
  ]) {
    const plot = plotFor(sample, axes)
    const anova = studyFor(sample, plot, 'anova')
    assert.deepEqual(run(sample, anova).r.groups, ['A', 'B', 'C'])
    for (const method of ['twoT', 'bootstrapDiff', 'permutation']) {
      const c = studyFor(sample, plot, method)
      assert.deepEqual(axesOf(c), axes)
      assert.deepEqual([c.x, c.y, c.wide], [2, 1, false])
      const pending = analyze(sample, c, filterIndices(sample, []))
      assert.match(pending.error, /select two groups/i)
      assert.deepEqual(pending.choices, ['A', 'B', 'C'])
      const selected = run(sample, { ...c, pair: ['C', 'A'], reps: 100 })
      assert.deepEqual(selected.r.groups, ['C', 'A'])
      assert.equal(selected.r.estimate, 5.5)
      assert.equal(selected.omitted, 2)
    }
  }
})

test('two proportions keep the selected outcome and grouping column even with a binary alternative', () => {
  const plot = plotFor(sample, { x: 2, y: 3 })
  const c = studyFor(sample, { ...plot, success: 'no' }, 'twoProp')
  assert.deepEqual([c.x, c.y], [2, 3])
  const pending = analyze(sample, c, filterIndices(sample, []))
  assert.match(pending.error, /select two groups/i)
  const selected = { ...c, pair: ['B', 'C'], test: true }
  const { r } = run(sample, selected)
  assert.equal(r.success, 'no')
  assert.deepEqual(r.groups, ['B', 'C'])
  const next = plotFor(sample, place(axesOf(c), 'y', 1), selected)
  assert.deepEqual(next, plotFor(sample, { x: 2, y: 1 }))
  assert.deepEqual(run(sample, next).groups, ['A', 'B', 'C'])
})

test('two numeric axes support either independent columns or complete matched pairs', () => {
  const data = parseCSV('Before,After\n1,4\n,6\n3,6\n4,8\n12,')
  const plot = plotFor(data, { x: 0, y: 1 })
  const independent = studyFor(data, plot, 'twoT')
  const paired = studyFor(data, plot, 'pairedT')
  assert.equal(independent.wide, true)
  assert.equal(paired.wide, false)
  assert.deepEqual(axesOf(independent), axesOf(paired))
  const wide = run(data, independent)
  assert.deepEqual(wide.r.groups, ['After', 'Before'])
  assert.equal(wide.r.n, 8)
  assert.equal(wide.r.estimate, 1)
  const matched = run(data, paired)
  assert.deepEqual(
    matched.points.map((p) => p.i),
    [0, 2, 3],
  )
  assert.equal(matched.r.estimate, 10 / 3)
})

test('estimation starts with tests hidden and test-only methods explicitly enable them', () => {
  for (const [x, y, estimates, tests] of [
    [0, -1, ['oneT', 'oneZ', 'bootstrap'], []],
    [-1, 3, ['oneProp', 'binomial'], ['gof']],
    [0, 1, ['correlation', 'regression', 'pairedT', 'twoT'], []],
    [3, 1, ['twoT', 'bootstrapDiff'], ['anova', 'permutation']],
    [2, 3, ['twoProp'], ['chiSquare']],
  ]) {
    const plot = plotFor(sample, { x, y })
    for (const method of estimates) assert.equal(studyFor(sample, plot, method).test, false, method)
    for (const method of tests) assert.equal(studyFor(sample, plot, method).test, true, method)
  }
})

test('changing the estimation method keeps an explicit claim only when compatible', () => {
  const mean = studyFor(sample, plotFor(sample, { x: 1, y: -1 }), 'oneT')
  const claim = { ...mean, test: true, nullValue: 4, alternative: 'greater' }
  const z = studyFor(sample, claim, 'oneZ')
  assert.deepEqual([z.test, z.nullValue, z.alternative], [true, 4, 'greater'])
  const interval = studyFor(sample, claim, 'bootstrap')
  assert.deepEqual([interval.test, interval.alternative], [false, 'two-sided'])
  const comparison = studyFor(sample, plotFor(sample, { x: 3, y: 1 }), 'twoT')
  const permutation = studyFor(sample, { ...comparison, test: true, nullValue: 2 }, 'permutation')
  assert.equal(permutation.nullValue, 0)
  run(sample, { ...permutation, reps: 100 })
  const back = studyFor(sample, { ...permutation, alternative: 'greater' }, 'twoT')
  assert.deepEqual([back.test, back.alternative], [false, 'two-sided'])
})

test('replacing or clearing an axis discards prior model, claim and plot choices', () => {
  const axes = { x: 0, y: 1 }
  const previous = {
    ...studyFor(sample, plotFor(sample, axes), 'regression'),
    plot: 'Residual plot',
    extras: [4],
    test: true,
    nullValue: 6,
    alternative: 'less',
    confidence: 0.99,
  }
  assert.ok(run(sample, previous).fit)
  for (const x of [2, -1]) {
    const next = plotFor(sample, place(axes, 'x', x), previous)
    assert.deepEqual(next, plotFor(sample, { x, y: 1 }, { confidence: 0.99 }))
    const a = run(sample, next)
    assert.equal(a.fit, undefined)
    assert.equal(a.r.pValue, undefined)
  }
})

test('scatter summaries and the optional fitted line describe the same complete pairs without inference', () => {
  const data = parseCSV('X,Y\n1,4\n2,3\n3,2\n4,3\n,100\n99,')
  const c = plotFor(data, { x: 0, y: 1 })
  const a = run(data, c)
  assert.equal(a.fit, undefined)
  assert.equal(a.missing, 2)
  assert.equal(a.r.n, 4)
  assert.equal(a.r.xStats.mean, 2.5)
  assert.equal(a.r.stats.mean, 3)
  assert.deepEqual(
    a.r.tables[0].rows.map((row) => row.slice(0, 2)),
    [
      ['X', 2.5],
      ['Y', 3],
    ],
  )
  assert.ok(Math.abs(a.r.r + 2 / Math.sqrt(10)) < 1e-12)
  const line = run(data, { ...c, line: true })
  assert.deepEqual(line.r, a.r)
  assert.ok(Math.abs(line.fit.slope + 0.4) < 1e-12)
  assert.ok(Math.abs(line.fit.intercept - 4) < 1e-12)
  for (const result of [line.fit, line.r]) {
    for (const key of ['pValue', 'statistic', 'ci']) assert.equal(result[key], undefined)
  }
})

test('scatter handles constant columns, single observations and two complete points', () => {
  const data = parseCSV('X,Y\n0.1,1\n0.1,2\n0.1,4\n0.2,0')
  for (const axes of [
    { x: 0, y: 1 },
    { x: 1, y: 0 },
  ]) {
    const c = { ...plotFor(data, axes), line: true }
    for (const rows of [[0, 1, 2], [0]]) {
      const a = run(data, c, rows)
      assert.equal(a.r.r, null)
      // A constant response yields a flat descriptive line. A constant
      // predictor, or a single point, cannot identify a line.
      if (axes.y === 0 && rows.length > 1) assert.deepEqual(a.fit, { slope: 0, intercept: 0.1 })
      else assert.equal(a.fit, undefined)
      assert.equal(a.r.n, rows.length)
    }
    const pair = run(data, c, [2, 3])
    assert.ok(Math.abs(pair.r.r + 1) < 1e-12)
  }
})
