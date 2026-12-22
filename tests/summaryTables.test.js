import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { resultCSV } from '../src/analysisTables.js'
import { plotFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { plotGuide } from '../src/statistics.js'
import { sampleTables, summarySelection } from '../src/summaryTables.js'

const data = parseCSV('X,Y,Site,Kind\n1,2,A,red\n3,6,A,blue\n5,10,B,blue\n9,,B,red\n,30,B,red')
const rows = filterIndices(data, [])
const individual = { scope: 'all', keys: ['mean', 'proportion'], active: 'mean' }
function view(x, y, options = {}, indices = rows) {
  return analyzeWorkspace(data, { ...plotFor(data, { x, y }), ...options }, indices)
}

test('blank, single and paired views have no selected measures or tests', () => {
  for (const [x, y] of [
    [-1, -1],
    [0, -1],
    [-1, 2],
    [0, 1],
    [0, 2],
    [2, 0],
    [2, 3],
  ]) {
    const a = view(x, y)
    assert.equal(a.c.test, false)
    assert.equal(summarySelection(a).picked, 0)
    assert.deepEqual(sampleTables(a, rows), [])
    assert.equal(plotGuide(a), null)
    const full = sampleTables(a, rows, true)
    assert.ok(full.length)
    assert.ok(full.every((t) => !t.headers.some((h) => /confidence|p-value|standard error/i.test(h))))
    assert.equal(summarySelection(a).picked, 0)
  }
})

test('a worksheet summary survives plotting and a named column maps to the matching axis', () => {
  const start = view(-1, -1, { individual })
  const before = sampleTables(start, rows)
  assert.equal(before.length, 2)
  const c = plotFor(data, { x: 1, y: 0 }, start.c)
  const plotted = analyzeWorkspace(data, c, rows)
  assert.deepEqual(sampleTables(plotted, rows), before)
  const single = view(-1, 1, { individual: { ...individual, scope: 1 } })
  assert.equal(summarySelection(single).individual.scope, 'axes')
  assert.deepEqual(sampleTables(single, rows)[0].rows, [['Y', 12]])
  const cleared = plotFor(data, { x: 0, y: -1 }, { individual: { scope: 'all', keys: [] } })
  assert.equal(cleared.individual, undefined)
})

test('individual means use available values while correlation and R² use complete pairs', () => {
  const a = view(0, 1, {
    individual: { ...individual, scope: 'axes' },
    statistics: ['correlation', 'rSquared'],
  })
  const [pair, columns] = sampleTables(a, rows)
  assert.deepEqual(columns.rows, [
    ['X', 4.5],
    ['Y', 12],
  ])
  assert.deepEqual(pair.keys, ['correlation', 'rSquared'])
  assert.ok(pair.rows[0].every((v) => Math.abs(v - 1) < 1e-12))
  assert.equal(a.fit, undefined)
  assert.equal(a.c.line, false)
  const fixed = parseCSV('X,Y\n2,4\n2,8')
  const [constant] = sampleTables(
    analyzeWorkspace(fixed, { ...a.c, individual: undefined }, [0, 1]),
    [0, 1],
  )
  assert.deepEqual(constant.rows[0].slice(0, 2), [null, null])
  assert.match(constant.rows[0].at(-1), /variation/)
})

test('categorical group summaries can survive a filter that leaves no complete pairs', () => {
  const indices = [3, 4]
  const a = view(
    0,
    1,
    { individual: { ...individual, scope: 'axes' }, shape: 3, statistics: ['correlation'] },
    indices,
  )
  assert.ok(a.error)
  assert.equal(summarySelection(a).pair, null)
  const [columns] = sampleTables(a, indices)
  assert.deepEqual(columns.rows, [
    ['red', 'X', 9],
    ['red', 'Y', 30],
  ])
})

test('mixed summaries show the chosen group statistics and differences in either orientation', () => {
  for (const [x, y] of [
    [2, 0],
    [0, 2],
  ]) {
    const a = view(x, y, {
      statistics: ['mean', 'sd', 'etaSquared'],
      compare: 'mean',
      stat: 'etaSquared',
    })
    const [groups, association] = sampleTables(a, rows)
    assert.deepEqual(groups.headers, ['Site', 'Mean', 'Std. deviation', 'Mean difference (A − B)'])
    assert.equal(groups.rows[0].at(-1), -5)
    assert.equal(association, undefined)
  }
})

test('two-way measures and individual summaries can be selected at the same time', () => {
  const a = view(2, 3, {
    statistics: ['percentX', 'percentY', 'cramersV'],
    individual: { scope: 'axes', keys: ['proportion'] },
  })
  const [columns, byRow, variables] = sampleTables(a, rows)
  assert.deepEqual(columns.displayHeaders, ['Kind', 'A (%)', 'B (%)'])
  assert.equal(columns.rows[0][1], 50)
  assert.equal(byRow.rows[0][1], 100 / 3)
  assert.deepEqual(variables.rows, [
    ['Site', 'B', 60],
    ['Site', 'A', 40],
    ['Kind', 'red', 60],
    ['Kind', 'blue', 40],
  ])
  assert.equal(summarySelection(a).picked, 3)
})

test('notebook entries with a legacy single-axis selection still show the chosen measures', () => {
  const a = view(0, -1, { statistics: ['n', 'median'], stat: 'median' })
  assert.equal(summarySelection(a).individual.active, 'median')
  assert.deepEqual(sampleTables(a, rows)[0].rows, [['X', 4]])
})

test('the blank worksheet has just three actions, with no retired statistics in the full table or CSV', () => {
  const a = view(-1, -1)
  assert.deepEqual(
    summarySelection(a).individual.sections.flatMap(([, opts]) => opts.map(([, label]) => label)),
    ['Mean and standard deviation', 'Five-number summary', 'Proportion (%)'],
  )
  const removed = [
    'n',
    'missing',
    'distinct',
    'count',
    'mode',
    'etaSquared',
    'cramersV',
    'jointCount',
    'covariance',
    'variance',
    'range',
    'iqr',
  ]
  for (const [x, y] of [
    [-1, -1],
    [0, -1],
    [-1, 2],
    [0, 1],
    [0, 2],
    [2, 3],
  ]) {
    const restored = view(x, y, { statistics: removed, individual: { scope: 'all', keys: removed } })
    assert.equal(summarySelection(restored).picked, 0)
    assert.deepEqual(sampleTables(restored, rows), [])
    for (const table of sampleTables(restored, rows, true)) {
      assert.ok(!table.keys.some((key) => removed.includes(key)))
      const exported = parseCSV(resultCSV(table))
      assert.deepEqual(
        exported.columns.map((column) => column.name),
        table.headers,
      )
      assert.ok(!table.headers.some((name) => /sample size|missing|cramér|eta squared/i.test(name)))
    }
  }
})
