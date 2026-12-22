import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV } from '../src/data.js'
import { analyze, filterIndices } from '../src/analysis.js'
import { plotFor, studyFor } from '../src/axes.js'
import { sampleLine, columnComparison, groupRows } from '../src/sample.js'

function inferFrom(a, indices, method, options = {}) {
  const c = { ...studyFor(a.data, a.c, method), ...options }
  const result = analyze(a.data, c, indices)
  assert.ifError(result.error)
  return result.r
}

function close(x, y) {
  assert.ok(Math.abs(x - y) < 1e-10, `${x} differs from ${y}`)
}

const scores = parseCSV('Before,After,Keep\n1,5,Y\n2,5,Y\n4,10,Y\n,18,Y\n12,,Y\n100,1,N')
const kept = filterIndices(scores, [{ index: 2, op: 'eq', value: 'Y' }])

test('descriptive lines match regression for the same complete pairs in either direction', () => {
  for (const axes of [
    { x: 0, y: 1 },
    { x: 1, y: 0 },
  ]) {
    const a = analyze(scores, plotFor(scores, axes), kept)
    const line = sampleLine(a)
    const fit = inferFrom(a, kept, 'regression')
    close(line.slope, fit.slope)
    close(line.intercept, fit.intercept)
    assert.equal(fit.n, 3)
    assert.equal(a.r.pValue, undefined)
    assert.equal(a.fit, undefined)
  }
})

test('constant response has a horizontal line while a constant predictor has no fit', () => {
  const a = analyze(scores, plotFor(scores, { x: 0, y: 1 }), [0, 1])
  assert.equal(a.r.r, null)
  assert.deepEqual(sampleLine(a), { slope: 0, intercept: 5 })
  assert.equal(sampleLine(analyze(scores, plotFor(scores, { x: 1, y: 0 }), [0, 1])), null)
  assert.equal(sampleLine(analyze(scores, a.c, [0])), null)
  assert.equal(sampleLine(analyze(scores, a.c, [])), null)
})

test('filtered paired and independent means match their corresponding interval estimates', () => {
  const a = analyze(scores, plotFor(scores, { x: 0, y: 1 }), kept)
  const paired = columnComparison(a, kept, true)
  assert.deepEqual(paired, {
    first: { n: 3, mean: 20 / 3 },
    second: { n: 3, mean: 7 / 3 },
    difference: 13 / 3,
  })
  const independent = columnComparison(a, kept, false)
  assert.deepEqual(independent, {
    first: { n: 4, mean: 9.5 },
    second: { n: 4, mean: 4.75 },
    difference: 4.75,
  })
  close(paired.difference, inferFrom(a, kept, 'pairedT').estimate)
  close(independent.difference, inferFrom(a, kept, 'twoT').estimate)
  const swapped = analyze(scores, plotFor(scores, { x: 1, y: 0 }), kept)
  close(columnComparison(swapped, kept, true).difference, -paired.difference)
  close(columnComparison(swapped, kept, false).difference, -independent.difference)
})

test('unmatched samples retain zero values and distinguish an absent mean from a zero mean', () => {
  const data = parseCSV('X,Y\n0,\n2,\n,5\n,6')
  const indices = filterIndices(data, [])
  const a = analyze(data, plotFor(data, { x: 0, y: 1 }), indices)
  const empty = { n: 0, mean: null }
  assert.deepEqual(columnComparison(a, indices, true), { first: empty, second: empty, difference: null })
  assert.deepEqual(columnComparison(a, [0], false), {
    first: empty,
    second: { n: 1, mean: 0 },
    difference: null,
  })
  const { difference } = columnComparison(a, indices, false)
  assert.equal(difference, 4.5)
  close(difference, inferFrom(a, indices, 'twoT').estimate)
})

const groups = parseCSV(
  'Site,Measure,Result\nB,2,no\nA,3,yes\nA,12,no\nB,9,no\nA,3,yes\nB,,yes\nB,10,\n,80,no\nC,4,yes',
)
const included = filterIndices(groups, [{ index: 0, op: 'ne', value: 'C' }])

test('group summaries preserve order and measurement roles when the plot is rotated', () => {
  for (const axes of [
    { x: 0, y: 1 },
    { x: 1, y: 0 },
  ]) {
    const a = analyze(groups, plotFor(groups, axes), included)
    const means = groupRows(a, 'mean')
    assert.deepEqual(means, [
      { name: 'B', n: 3, value: 7, count: null },
      { name: 'A', n: 3, value: 6, count: null },
    ])
    assert.deepEqual(
      groupRows(a, 'median').map((g) => g.value),
      [9, 3],
    )
    close(means[0].value - means[1].value, inferFrom(a, included, 'twoT').estimate)
  }
})

test('event counts use each group denominator, including groups with zero successes', () => {
  const a = analyze(groups, plotFor(groups, { x: 0, y: 2 }), included)
  const proportions = groupRows(a, 'proportion', 'yes')
  assert.deepEqual(proportions, [
    { name: 'B', n: 3, count: 1, value: 1 / 3 },
    { name: 'A', n: 3, count: 2, value: 2 / 3 },
  ])
  const reduced = included.filter((i) => i !== 5)
  const changed = analyze(groups, a.c, reduced)
  const rows = groupRows(changed, 'proportion', 'yes')
  assert.deepEqual(rows[0], { name: 'B', n: 2, count: 0, value: 0 })
  close(
    rows[0].value - rows[1].value,
    inferFrom(changed, reduced, 'twoProp', { success: 'yes' }).estimate,
  )
  assert.equal(groupRows(changed, 'proportion', 'no')[0].value, 1)
})
