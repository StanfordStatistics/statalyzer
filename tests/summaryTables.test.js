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
const individual = { keys: ['mean', 'proportion'], active: 'mean' }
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
    assert.equal(full.length > 0, x >= 0 || y >= 0)
    assert.ok(full.every((t) => !t.headers.some((h) => /confidence|p-value|standard error/i.test(h))))
    assert.equal(summarySelection(a).picked, 0)
  }
})

test('only the current axes have summary actions, even with an old worksheet selection', () => {
  const stale = { ...individual, scope: 'all' }
  const start = view(-1, -1, { individual: stale })
  assert.deepEqual(summarySelection(start).individual.sections, [])
  assert.deepEqual(sampleTables(start, rows), [])
  assert.deepEqual(sampleTables(start, rows, true), [])
  for (const scope of [0, 'all', 'axes']) {
    const single = view(-1, 1, { individual: { ...individual, scope } })
    assert.deepEqual(summarySelection(single).individual.columns, [1])
    assert.deepEqual(sampleTables(single, rows)[0].rows, [['Y', 12]])
  }
  const pair = view(1, 0, { individual: stale })
  assert.deepEqual(
    sampleTables(pair, rows).map((t) => t.rows),
    [
      [
        ['Y', 12],
        ['X', 4.5],
      ],
    ],
  )
  const next = plotFor(data, { x: 2, y: -1 }, pair.c)
  assert.equal(next.individual, undefined)
  const replaced = analyzeWorkspace(data, next, rows)
  assert.deepEqual(summarySelection(replaced).individual.columns, [2])
  assert.deepEqual(sampleTables(replaced, rows), [])
})

test('individual means use available values while correlation and R² use complete pairs', () => {
  const a = view(0, 1, {
    individual,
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
  const a = view(0, 1, { individual, shape: 3, statistics: ['correlation'] }, indices)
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
    individual: { keys: ['proportion'] },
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

test('mixed axes offer three individual actions, with no retired statistics in the full table or CSV', () => {
  const a = view(0, 2)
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
    const restored = view(x, y, { statistics: removed, individual: { keys: removed } })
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
