import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, filterIndices } from '../src/analysis.js'
import { plotFor, plotLabels, studyFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { plotData } from '../src/plotData.js'

const data = parseCSV('Count,Residual,Site,Outcome\n1,4,A,yes\n2,5,A,no\n3,8,B,yes\n4,7,B,no')
const facets = { col: 2, row: 3 }

function labels(x, y, type, method, options) {
  const plot = plotFor(data, { x, y }, options)
  const c = method ? { ...studyFor(data, plot, method), reps: 100 } : plot
  const a = analyze(data, c, filterIndices(data, []))
  assert.ifError(a.error)
  return plotLabels(c, plotData(a, type))
}

test('invalid plots keep assigned controls accessible until cleared', () => {
  assert.deepEqual(plotLabels(plotFor(data, { x: -1, y: -1 })), { edges: {}, sources: {} })
  assert.deepEqual(plotLabels(plotFor(data, { x: -1, y: 0 }, { facets })), {
    edges: { y: 0, ...facets },
    sources: {},
  })
})

test('axis controls follow screen placement in either orientation', () => {
  for (const [x, y, type, edges] of [
    [0, -1, 'Histogram', { x: 0 }],
    [-1, 0, 'Histogram', { y: 0 }],
    [-1, 2, 'Bar chart', { y: 2 }],
    [0, 2, 'Box plot', { x: 0, y: 2 }],
    [2, 0, 'Group means', { x: 2, y: 0 }],
    [2, 3, 'Heatmap', { x: 2, y: 3 }],
  ]) {
    assert.deepEqual(labels(x, y, type), { edges, sources: {} })
  }
  assert.deepEqual(labels(0, 1, 'Scatterplot', 'pairedT', { facets }), {
    edges: { x: 0, y: 1, ...facets },
    sources: {},
  })
})

test('bar segments and fitted values leave one original variable on its axis', () => {
  for (const type of ['Bar chart', 'Relative frequency']) {
    assert.deepEqual(labels(2, 3, type), { edges: { x: 2 }, sources: { y: 3 } })
  }
  assert.deepEqual(labels(0, 1, 'Fitted vs. observed', 'regression'), {
    edges: { y: 1 },
    sources: { x: 0 },
  })
})

test('calculated axes retain their titles while facets keep their controls', () => {
  for (const [type, method] of [
    ['Residual plot', 'regression'],
    ['Differences', 'pairedT'],
    ['Paired values', 'pairedT'],
    ['Box plot', 'twoT'],
  ]) {
    assert.deepEqual(labels(0, 1, type, method, { facets }), {
      edges: facets,
      sources: { x: 0, y: 1 },
    })
  }
})

test('simulations preserve the assignments without labeling axes or showing panels', () => {
  assert.deepEqual(labels(-1, 0, 'Bootstrap distribution', 'bootstrap', { facets }), {
    edges: {},
    sources: { y: 0, ...facets },
  })
  assert.deepEqual(labels(2, 0, 'Null distribution', 'permutation', { facets }), {
    edges: {},
    sources: { x: 2, y: 0, ...facets },
  })
})
