import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV } from '../src/data.js'
import { analyze } from '../src/analysis.js'
import { plotFor, retypePlot, studyFor } from '../src/axes.js'
import {
  plotGuide,
  scatterValues,
  selection,
  toggleStatistic,
  checked,
  changePercentage,
} from '../src/statistics.js'

const data = parseCSV('Before,After,Group,Event\n2,3,A,Y\n4,5,A,N\n6,11,B,N\n8,13,B,N')
const all = [0, 1, 2, 3]
function plot(x, y = -1) {
  return analyze(data, plotFor(data, { x, y }), all)
}
function change(a, diff) {
  return analyze(data, { ...a.c, ...diff }, all)
}
function toggle(a, key) {
  return change(a, toggleStatistic(a, key))
}

test('each new plot starts with no selected statistics, guide or regression line', () => {
  for (const a of [plot(0), plot(-1, 1), plot(2), plot(0, 1), plot(2, 0), plot(1, 2), plot(2, 3)]) {
    assert.ifError(a.error)
    assert.deepEqual(selection(a).keys, [])
    assert.equal(selection(a).active, undefined)
    assert.equal(plotGuide(a), null)
    assert.equal(a.c.line, false)
  }
})

test('the picker is specific to the roles and allows independent measures', () => {
  const options = (a) => [...selection(a).labels.keys()]
  assert.deepEqual(options(plot(2)), ['proportion'])
  assert.deepEqual(options(plot(2, 3)), ['percentX', 'percentY', 'percentTotal'])
  assert.deepEqual(selection(plot(2, 3)).sections, [['Two-way table', [['twoWay', 'Proportion (%)']]]])
  assert.ok(options(plot(0, 1)).includes('slope'))
  assert.ok(!options(plot(0, 1)).includes('median'))
  assert.deepEqual(options(plot(2, 0)), options(plot(0)))
  assert.deepEqual(options(plot(0)), ['mean', 'sd', 'min', 'q1', 'median', 'q3', 'max'])
  const median = toggle(plot(0), 'median')
  assert.equal(plotGuide(median), 'median')
  const withSpread = toggle(median, 'sd')
  assert.deepEqual(selection(withSpread).keys, ['median', 'sd'])
  assert.equal(plotGuide(withSpread), null)
  const again = toggle(withSpread, 'sd')
  assert.equal(plotGuide(again), 'median')
  assert.deepEqual(selection(toggle(again)).keys, [])
  assert.equal(plotGuide(toggle(again, 'median')), null)
})

test('two-way proportions start within X and changing the denominator invalidates only that comparison', () => {
  const a = toggle(plot(2, 3), 'twoWay')
  assert.deepEqual(a.c.statistics, ['percentX'])
  assert.equal(checked(a.c.statistics, 'twoWay'), true)
  const cells = a.groups.map((group) => ({ key: 'percentX', group, outcome: 'Y' }))
  const compared = change(a, { proportions: cells, interval: { key: 'proportionDifference' } })
  const b = change(compared, changePercentage(compared, 'percentY'))
  assert.deepEqual(b.c.statistics, ['percentY'])
  assert.deepEqual(b.c.proportions, [])
  assert.equal(b.c.interval, null)
  assert.deepEqual(toggle(b, 'twoWay').c.statistics, [])
  const separate = change(a, {
    interval: { individual: true, key: 'proportion', variable: 2, outcome: 'A' },
  })
  assert.equal(changePercentage(separate, 'percentTotal').interval, undefined)
  assert.deepEqual(changePercentage(a, 'count'), {})
  assert.deepEqual(changePercentage(plot(2), 'percentX'), {})
})

test('category highlighting follows selection and clears with the last statistic', () => {
  for (const key of ['jointCount', 'percentX', 'percentY', 'percentTotal', 'cramersV']) {
    assert.equal(plotGuide(toggle(plot(2, 3), key)), null)
  }
  const a = change(toggle(plot(3), 'proportion'), { event: 'Y' })
  assert.deepEqual(plotGuide(a), { event: 'Y' })
  assert.deepEqual(toggleStatistic(a, 'count'), {})
  const filtered = analyze(data, a.c, [1, 2, 3])
  assert.deepEqual(plotGuide(filtered), { event: 'N' })
  const cleared = toggle(a, 'proportion')
  assert.equal(cleared.c.event, null)
  assert.equal(cleared.c.compare, null)
  assert.equal(plotGuide(cleared), null)
})

test('the regression line is an explicit scatter statistic independent of its coefficients', () => {
  const a = plot(0, 1)
  assert.equal(selection(a).labels.get('line'), 'Regression line')
  assert.ok(!selection(plot(1)).labels.has('line'))
  assert.ok(!selection(plot(1, 2)).labels.has('line'))
  const slope = toggle(a, 'slope')
  const intercept = toggle(a, 'intercept')
  assert.equal(scatterValues(slope, all).slope, '1.8')
  assert.equal(scatterValues(intercept, all).intercept, '−1')
  for (const only of [slope, intercept, toggle(a, 'correlation')]) {
    assert.equal(only.c.line, false)
    assert.equal(only.fit, undefined)
    assert.equal(scatterValues(only, all).line, '—')
  }
  const line = toggle(slope, 'line')
  assert.deepEqual(selection(line).keys, ['slope', 'line'])
  assert.equal(selection(line).active, 'line')
  assert.equal(line.c.line, true)
  assert.ok(line.fit)
  assert.equal(scatterValues(line, all).line, 'ŷ = −1 + 1.8x')
  const remaining = toggle(line, 'line')
  assert.deepEqual(selection(remaining).keys, ['slope'])
  assert.equal(remaining.fit, undefined)
  assert.equal(scatterValues(remaining, all).slope, '1.8')
  const onlyLine = toggle(line, 'slope')
  assert.deepEqual(selection(onlyLine).keys, ['line'])
  assert.ok(onlyLine.fit)
  const cleared = toggle(onlyLine)
  assert.deepEqual(selection(cleared).keys, [])
  assert.equal(cleared.c.line, false)
  assert.equal(cleared.fit, undefined)
})

test('saved scatterplots with a previous chart line appear checked and can be cleared', () => {
  const legacy = change(plot(0, 1), { line: true, stat: 'slope', statistics: ['slope'] })
  assert.deepEqual(selection(legacy).keys, ['slope', 'line'])
  assert.equal(selection(legacy).active, 'slope')
  assert.deepEqual(legacy.c.statistics, ['slope'])
  assert.equal(toggle(legacy, 'line').fit, undefined)
  const manual = change(plot(0, 1), { line: true })
  assert.deepEqual(selection(manual).keys, ['line'])
  assert.equal(toggle(manual).fit, undefined)
})

test('correlation preserves an explicit fit and a confidence band needs a separate choice', () => {
  const a = plot(0, 1)
  const correlation = toggle(a, 'correlation')
  assert.equal(studyFor(data, correlation.c, 'correlation').line, false)
  const both = toggle(correlation, 'line')
  const study = studyFor(data, both.c, 'correlation')
  assert.equal(study.line, true)
  assert.equal(study.band, false)
  const model = studyFor(data, a.c, 'regression')
  assert.equal(model.line, true)
  assert.equal(model.band, false)
})

test('the equation follows the plotted fit and stays unavailable without predictor variation', () => {
  const d = parseCSV('X,Y\n1,6\n2,4\n1,5')
  const c = plotFor(d, { x: 0, y: 1 })
  const initial = analyze(d, c, [0, 1, 2])
  const requested = { ...c, ...toggleStatistic(initial, 'line') }
  const fitted = analyze(d, requested, [0, 1])
  assert.equal(scatterValues(fitted, [0, 1]).line, 'ŷ = 8 − 2x')
  for (const rows of [[0, 2], [0]]) {
    const constant = analyze(d, requested, rows)
    assert.ifError(constant.error)
    assert.deepEqual(selection(constant).keys, ['line'])
    assert.equal(constant.fit, undefined)
    assert.equal(scatterValues(constant, rows).line, '—')
  }
})

test('mean guides on a scatterplot follow the focused statistic', () => {
  const a = plot(0, 1)
  const onlyX = toggle(a, 'meanX')
  assert.equal(plotGuide(onlyX), 'meanX')
  const both = toggle(onlyX, 'meanY')
  assert.equal(plotGuide(both), 'meanY')
  assert.equal(plotGuide(change(both, { stat: 'meanX' })), 'meanX')
})

test('mean difference needs a design and removing it clears that design', () => {
  const a = toggle(plot(0, 1), 'difference')
  assert.equal(scatterValues(a, all).difference, 'Choose design')
  const paired = change(a, { design: 'paired' })
  assert.equal(scatterValues(paired, all).difference, '3')
  assert.equal(toggle(paired, 'difference').c.design, null)
})

test('axis or type changes reset choices while inference and visual edits keep them', () => {
  const a = toggle(toggle(plot(0), 'median'), 'mean')
  const next = change(a, { facets: { col: 2, row: -1 }, color: 3 })
  const config = { ...studyFor(data, next.c, 'oneT'), exploration: next.c }
  const back = analyze(data, config.exploration, all)
  assert.deepEqual(selection(back).keys, ['median', 'mean'])
  assert.equal(plotGuide(back), 'mean')
  assert.deepEqual(selection(analyze(data, plotFor(data, { x: 1, y: -1 }, next.c), all)).keys, [])
  const changed = structuredClone(data)
  changed.columns[0].type = 'category'
  changed.rows.forEach((row) => (row[0] = String(row[0])))
  const reset = analyze(changed, retypePlot(changed, next.c, 0), all)
  assert.deepEqual(selection(reset).keys, [])
  assert.equal(plotGuide(reset), null)
})
