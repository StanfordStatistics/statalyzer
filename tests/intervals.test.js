import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { resultCSV } from '../src/analysisTables.js'
import { plotFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { estimateColumns, intervalTarget, intervalTable, sameEstimate } from '../src/intervals.js'
import { sampleTables } from '../src/summaryTables.js'

const penguins = parseCSV(readFileSync(new URL('../src/penguins.csv', import.meta.url), 'utf8'))
const columns = parseCSV('X,Y\n3,4\n4,7\n6,8\n8,\n,14\n14,20')
const mean = ['mean', 'sd']
function worksheet(data, x, y, options = {}, indices = filterIndices(data, [])) {
  return analyzeWorkspace(data, { ...plotFor(data, { x, y }), ...options }, indices)
}
function selected(a, key, rowIndex = 0, col, full = false) {
  const table = sampleTables(a, a.indices, full).find((table) => table.keys.includes(key))
  const row = table.rows[rowIndex]
  const target = intervalTarget(a, table, col ?? table.keys.indexOf(key), row)
  assert.ok(target)
  return { table, target, output: intervalTable(a, target) }
}
function near(values, expected) {
  assert.equal(values.length, expected.length)
  values.forEach((v, i) =>
    assert.ok(
      Number.isFinite(v) && Math.abs(v - expected[i]) < 1e-8,
      v + ' differs from ' + expected[i],
    ),
  )
}

// Numerical references from R's t.test and prop.test(correct = FALSE).
test('a cell identifies one group and the table stays descriptive until the click', () => {
  const a = worksheet(penguins, 1, 2, { statistics: mean })
  const { table, target, output } = selected(a, 'mean')
  assert.equal(a.c.interval, undefined)
  assert.deepEqual(table.headers, ['island', 'Mean', 'Std. deviation'])
  assert.deepEqual(target, { key: 'mean', group: 'Torgersen' })
  assert.equal(estimateColumns(a, table)[1].single, null)
  assert.equal(intervalTarget(a, table, 2, table.rows[0]), null)
  assert.equal(output.method, 'One-sample t')
  near(output.rows[0], [38.95098039215686, 38.10009599237046, 39.80186479194327])
  const b = intervalTarget(a, table, 1, table.rows[1])
  assert.equal(sameEstimate(target, b), false)
  const at90 = intervalTable(a, b, 0.9)
  near(at90.rows[0].slice(-2), [44.64659012434002, 45.86837993554021])
  const exported = parseCSV(resultCSV(at90))
  assert.deepEqual(
    exported.columns.map((c) => c.name),
    ['Mean · bill_length_mm · island = Biscoe', '90% lower', '90% upper'],
  )
  assert.deepEqual(exported.rows, at90.rows)
})

test('a difference follows the selected groups and reverses both bounds', () => {
  const options = { statistics: mean, compare: 'mean', summaryPair: ['Torgersen', 'Biscoe'] }
  const a = worksheet(penguins, 1, 2, options)
  const { table, target, output } = selected(a, 'meanDifference')
  assert.equal(output.method, 'Welch’s t')
  assert.deepEqual(estimateColumns(a, table)[3].single, target)
  assert.equal(intervalTarget(a, table, 3, table.rows[1]), null)
  const expected = [-6.306504637783256, -7.418234353861592, -5.19477492170492]
  near(output.rows[0], expected)
  const reversed = worksheet(penguins, 1, 2, { ...options, summaryPair: ['Biscoe', 'Torgersen'] })
  near(intervalTable(reversed, target).rows[0], [-expected[0], -expected[2], -expected[1]])
})

test('all-variable selection uses available observations and follows the variable through filters and renames', () => {
  const choice = { individual: { scope: 'all', keys: mean } }
  const a = worksheet(columns, -1, -1, choice)
  const { target, output } = selected(a, 'mean', 1)
  assert.equal(output.rows[0][0], 10.6)
  const edited = structuredClone(columns)
  edited.columns[1].name = 'After'
  const next = worksheet(edited, -1, -1, choice, [3, 2, 0, 1])
  const again = selected(next, 'mean', 1)
  assert.equal(sameEstimate(again.target, target), true)
  const filtered = intervalTable(next, target)
  assert.equal(filtered.label, 'After')
  near(filtered.rows[0].slice(0, 1), [19 / 3])
  const complete = selected(worksheet(columns, 0, 1), 'mean', 1, undefined, true)
  near(complete.output.rows[0].slice(0, 1), [9.75])
})

test('matched pairs and separate columns use the correct samples even with missing cells', () => {
  const stats = { statistics: ['difference'] }
  const a = worksheet(columns, 0, 1, stats)
  const [table] = sampleTables(a, a.indices)
  assert.equal(intervalTarget(a, table, 0, table.rows[0]), null)
  const paired = selected(worksheet(columns, 0, 1, { ...stats, design: 'paired' }), 'difference')
  assert.equal(paired.output.method, 'Paired t')
  near(paired.output.rows[0], [3, -0.4374348818583086, 6.4374348818583087])
  const independent = selected(
    worksheet(columns, 0, 1, { ...stats, design: 'independent' }),
    'difference',
  )
  assert.equal(independent.output.method, 'Welch’s t')
  near(independent.output.rows[0], [3.6, -4.563207737029986, 11.763207737029985])
})

test('a click covers each observed categorical combination once, including insufficient samples', () => {
  const data = parseCSV(
    'Value,Group,Site,Color\n1,A,S,red\n1,A,S,red\n3,A,S,blue\n6,A,N,red\n8,A,N,red\n8,B,W,blue',
  )
  const a = worksheet(data, 0, 1, { statistics: mean, facets: { col: 2 }, color: 3, shape: 3 })
  const { table, target } = selected(a, 'mean', 2)
  const columns = estimateColumns(a, table, target)
  assert.equal(columns.find(Boolean).selected, true)
  const output = intervalTable(a, { ...target, focus: ['N', 'red'] })
  assert.equal(output.rows.length, 4)
  assert.deepEqual(output.rows[0].slice(0, 3), ['N', 'red', 7])
  near(output.rows[0].slice(3, 5), [7 - 12.7062047361747, 7 + 12.7062047361747])
  assert.match(output.rows[1].at(-1), /variation/)
  assert.match(output.rows[2].at(-1), /two observations/)
  assert.match(output.rows[3].at(-1), /No observations/)
  assert.equal(parseCSV(resultCSV(output)).rows.length, 4)
})

test('a proportion click uses the actual event, including zero successes in another group', () => {
  const data = parseCSV('Event,Site\nno,A\nyes,A\nno,A\nno,A\nno,B\nno,B\n,A')
  const a = worksheet(data, 0, -1, { individual: { scope: 'axes', keys: ['proportion'] }, shape: 1 })
  const { target, output } = selected(a, 'proportion', 1)
  assert.equal(target.outcome, 'yes')
  assert.equal(output.method, 'Wilson score')
  near(output.rows[0].slice(1), [25, 4.558726080970059, 69.9358157417598])
  assert.deepEqual(output.rows[1].slice(0, 3), ['B', 0, 0])
  assert.ok(output.rows[1][3] > 0)
})

test('two-way percentages preserve the column, row or overall denominator', () => {
  const data = parseCSV('Group,Event\nA,yes\nA,no\nA,no\nB,yes\nB,yes\nB,yes\nB,no\nA,\n,no')
  const a = worksheet(data, 0, 1, { statistics: ['percentX', 'percentY', 'percentTotal', 'jointCount'] })
  for (const [key, n] of [
    ['percentX', 3],
    ['percentY', 4],
    ['percentTotal', 7],
  ]) {
    const { output } = selected(a, key)
    near(output.rows[0].slice(0, 1), [100 / n])
  }
  const counts = sampleTables(a, a.indices).find((t) => t.keys.includes('jointCount'))
  assert.equal(counts, undefined)
})

test('difference in proportions keeps the subtraction direction and reports percentage points', () => {
  const data = parseCSV(
    'Group,Event\n' +
      'A,yes\n'.repeat(30) +
      'A,no\n'.repeat(20) +
      'B,yes\n'.repeat(20) +
      'B,no\n'.repeat(30),
  )
  const a = worksheet(data, 0, 1, {
    statistics: ['percentX'],
    proportions: ['A', 'B'].map((group) => ({ key: 'percentX', group, outcome: 'yes' })),
  })
  const { output } = selected(a, 'proportionDifference')
  near(output.rows[0], [20, 0.7963532945787638, 39.2036467054212245])
  assert.match(output.headers[0], /yes · A − B/)
  assert.equal(output.method, 'Unpooled z')
})

test('a five-number summary never offers an interval, even on a median comparison', () => {
  const a = worksheet(penguins, 1, 2, {
    statistics: ['min', 'q1', 'median', 'q3', 'max'],
    compare: 'median',
    summaryPair: ['Dream', 'Biscoe'],
  })
  const [table] = sampleTables(a, a.indices)
  assert.ok(estimateColumns(a, table).every((v) => v === null))
})
