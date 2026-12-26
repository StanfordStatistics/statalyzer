import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { resultCSV } from '../src/analysisTables.js'
import { plotFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import {
  cellTarget,
  comparesColumns,
  estimateColumns,
  intervalTable,
  selectEstimate,
  selectionOrder,
} from '../src/intervals.js'
import { changePercentage } from '../src/statistics.js'
import { sampleTables } from '../src/summaryTables.js'
import {
  currentAnalysis,
  currentDataset,
  initialWorkspace,
  workspaceReducer,
} from '../src/workspaceState.js'

const penguins = parseCSV(readFileSync(new URL('../src/penguins.csv', import.meta.url), 'utf8'))
const statistics = ['mean', 'sd']
const individual = { keys: statistics }
function view(data, x, y, choices, full = false) {
  const config = { ...plotFor(data, { x, y }), ...choices }
  const a = analyzeWorkspace(data, config, filterIndices(data, []))
  const [table] = sampleTables(a, a.indices, full)
  const cell = (row, col = table.keys.indexOf('mean')) => cellTarget(a, table, col, table.rows[row])
  const click = (...targets) =>
    targets.reduce((current, target) => selectEstimate(a, current, target), null)
  return { a, table, cell, click }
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

test('two group means yield an immediate ordered Welch interval on either axis and in the full table', () => {
  for (const [x, y, full] of [
    [1, 2, false],
    [2, 1, false],
    [1, 2, true],
  ]) {
    const { a, table, cell, click } = view(penguins, x, y, { statistics }, full)
    const first = cell(0),
      second = cell(1)
    assert.equal(intervalTable(a, click(first)).method, 'One-sample t')
    const selection = click(first, second)
    assert.equal(selectionOrder(selection, first), 1)
    assert.equal(selectionOrder(selection, second), 2)
    assert.ok(estimateColumns(a, table, selection)[1].selected)
    const ci = intervalTable(a, selection)
    assert.equal(ci.method, 'Welch’s t')
    assert.match(ci.label, /Torgersen − Biscoe/)
    const expected = [
      38.95098039215686, 45.25748502994012, -6.306504637783256, -7.418234353861592, -5.19477492170492,
    ]
    near(ci.rows[0], expected)
    const [left, right, d, lo, hi] = expected
    near(intervalTable(a, click(second, first)).rows[0], [right, left, -d, -hi, -lo])
    const exported = parseCSV(resultCSV(ci))
    near(exported.rows[0], expected)
    assert.match(exported.columns[3].name, /95% lower/)
  }
})

test('clicking the same value deselects it and a new third value replaces only the second', () => {
  const { a, cell, click } = view(penguins, 0, 2, { statistics })
  const [first, second, third] = [cell(0), cell(1), cell(2)]
  assert.equal(click(first, first), null)
  assert.deepEqual(click(first, second, first), second)
  assert.deepEqual(click(first, second, second), first)
  assert.deepEqual(click(first, second, third).cells, [first, third])
  const reordered = analyzeWorkspace(penguins, a.c, a.indices.toReversed())
  near(
    intervalTable(reordered, click(first, second)).rows[0],
    intervalTable(a, click(first, second)).rows[0],
  )
})

const percentages = parseCSV(
  'Group,Place\n' +
    'A,east\n'.repeat(30) +
    'A,west\n'.repeat(10) +
    'B,east\n'.repeat(20) +
    'B,west\n'.repeat(40),
)

test('the two clicked percentages determine the samples and denominator, and both estimates are exported in percent', () => {
  for (const [key, method, expected] of [
    ['percentX', 'Unpooled z', [75, 100 / 3, 125 / 3, 23.71270791550714, 59.6206254178262]],
    ['percentY', 'Multinomial z', [60, 40, 20, -7.158057617828112, 47.158057617828113]],
    ['percentTotal', 'Multinomial z', [30, 10, 20, 8.240216092759681, 31.759783907240326]],
  ]) {
    const { a, cell, click } = view(percentages, 0, 1, { statistics: [key] })
    const first = cell(0, 1),
      second = key === 'percentTotal' ? cell(1, 1) : cell(0, 2)
    assert.equal(intervalTable(a, click(first)).method, 'Wilson score')
    const pair = click(first, second)
    const ci = intervalTable(a, pair)
    assert.equal(ci.method, method)
    near(ci.rows[0], expected)
    near(parseCSV(resultCSV(ci)).rows[0], expected)
    assert.match(ci.headers[2], /\(pp\)/)
    assert.ok(intervalTable(a, pair, 0.99).rows[0][4] > ci.rows[0][4])
    assert.equal(changePercentage({ ...a, c: { ...a.c, interval: pair } }, 'percentY').interval, null)
  }
})

test('equal displayed percentages are distinct cells and one-variable categories share a denominator', () => {
  const { a, cell, click } = view(percentages, -1, 1, { individual: { keys: ['proportion'] } })
  const result = intervalTable(a, click(cell(0, 2), cell(1, 2)))
  assert.equal(result.method, 'Multinomial z')
  near(result.rows[0].slice(0, 3), [50, 50, 0])
  assert.ok(result.rows[0][3] < 0 && result.rows[0][4] > 0)
  const two = view(percentages, 0, 1, { individual: { keys: ['proportion'] } })
  assert.deepEqual(two.click(two.cell(0, 2), two.cell(2, 2)), two.cell(2, 2))
})

test('two measurement columns require a design and use only the appropriate rows', () => {
  const data = parseCSV('X,Y\n3,4\n4,7\n6,8\n8,\n,14\n14,20')
  const { a, cell, click } = view(data, 0, 1, { individual })
  const target = click(cell(1), cell(0))
  assert.ok(comparesColumns(target))
  assert.equal(intervalTable(a, target), null)
  const matched = intervalTable(a, { ...target, design: 'paired' })
  const separate = intervalTable(a, { ...target, design: 'independent' })
  assert.equal(matched.method, 'Paired t')
  assert.equal(separate.method, 'Welch’s t')
  near(matched.rows[0], [9.75, 6.75, 3, -0.4374348818583086, 6.4374348818583087])
  near(separate.rows[0], [10.6, 7, 3.6, -4.563207737029986, 11.763207737029985])
  near(
    intervalTable(a, { ...click(cell(0), cell(1)), design: 'paired' }).rows[0],
    [6.75, 9.75, -3, -6.4374348818583087, 0.4374348818583086],
  )
})

test('within-panel comparisons repeat per stratum while two color groups use their own observations', () => {
  const data = parseCSV(
    'Site,Group,Score\nS,A,1\nS,A,3\nS,B,4\nS,B,6\nN,A,1\nN,A,5\nN,B,6\nN,B,10\nW,A,15',
  )
  const { a, cell, click } = view(data, 1, 2, { statistics, facets: { col: 0, row: -1 } })
  const within = click(cell(2), cell(3))
  const rows = intervalTable(a, within).rows
  assert.deepEqual(rows[0].slice(0, 4), ['N', 3, 8, -5])
  assert.deepEqual(rows[1].slice(0, 4), ['S', 2, 5, -3])
  assert.equal(rows[2][3], null)
  assert.match(rows[2].at(-1), /Both groups/)
  const colors = view(data, 2, -1, { individual, color: 0 })
  const pair = colors.click(colors.cell(0), colors.cell(1))
  const across = intervalTable(colors.a, pair)
  assert.equal(across.rows.length, 1)
  near(across.rows[0].slice(0, 3), [3.5, 5.5, -2])
  assert.equal(selectionOrder(pair, colors.cell(2)), 0)
  assert.equal(across.method, 'Welch’s t')
  let h = workspaceReducer(initialWorkspace(data), {
    type: 'replace',
    c: { ...colors.a.c, interval: pair },
  })
  h = workspaceReducer(h, { type: 'update', diff: { color: -1 } })
  assert.equal(currentAnalysis(currentDataset(h.now)).c.interval, null)
  h = workspaceReducer(h, { type: 'undo' })
  assert.deepEqual(currentAnalysis(currentDataset(h.now)).c.interval, pair)
})

test('two selections survive column shifts and remain local to the plot', () => {
  const data = parseCSV('Site,Before,After\nS,1,4\nS,2,6\nN,3,8')
  const { a, cell, click } = view(data, 1, 2, { individual })
  const interval = { ...click(cell(1), cell(0)), design: 'paired' }
  let h = workspaceReducer(initialWorkspace(data), { type: 'replace', c: { ...a.c, interval } })
  h = workspaceReducer(h, { type: 'newPlot' })
  const smaller = parseCSV('Before,After\n1,4\n2,6\n3,8')
  h = workspaceReducer(h, { type: 'edit', data: smaller, removed: 0 })
  const [first, second] = currentDataset(h.now).plots
  assert.equal(second.c.interval, undefined)
  assert.deepEqual(
    first.c.interval.cells.map((c) => c.variable),
    [1, 0],
  )
  const b = analyzeWorkspace(smaller, first.c, [0, 1, 2])
  near(intervalTable(b, b.c.interval).rows[0].slice(0, 3), [6, 2, 4])
})

test('Mean difference offers the two clickable means once, alongside any selected relationship statistics', () => {
  const data = parseCSV('Before,After\n2,3\n4,8\n6,\n,7')
  const { a, table, cell, click } = view(data, 0, 1, { statistics: ['difference'] })
  assert.deepEqual(table.rows, [
    ['Before', 4],
    ['After', 6],
  ])
  const target = click(cell(0), cell(1))
  assert.equal(intervalTable(a, target), null)
  near(intervalTable(a, { ...target, design: 'paired' }).rows[0].slice(0, 3), [3, 5.5, -2.5])
  near(intervalTable(a, { ...target, design: 'independent' }).rows[0].slice(0, 3), [4, 6, -2])
  const { a: both } = view(data, 0, 1, { statistics: ['difference', 'correlation'], individual })
  const tables = sampleTables(both, both.indices)
  assert.deepEqual(
    tables.map((t) => t.keys),
    [['correlation'], [null, 'mean', 'sd']],
  )
})

test('adding a facet repeats a comparison without retaining positions in the old table', () => {
  const data = parseCSV('Site,Group,Score\nS,A,1\nS,A,3\nS,B,4\nS,B,6\nN,A,1\nN,A,5\nN,B,6\nN,B,10')
  const { a, cell, click } = view(data, 1, 2, { statistics })
  const interval = click(cell(0), cell(1))
  let h = workspaceReducer(initialWorkspace(data), { type: 'replace', c: { ...a.c, interval } })
  h = workspaceReducer(h, { type: 'update', diff: { facets: { col: 0, row: -1 } } })
  const config = currentAnalysis(currentDataset(h.now)).c
  const b = analyzeWorkspace(data, config, a.indices)
  const comparison = intervalTable(b, config.interval)
  assert.deepEqual(
    comparison.rows.map((r) => [r[0], r[3]]),
    [
      ['S', -3],
      ['N', -5],
    ],
  )
  assert.deepEqual(comparison.headers.slice(0, 3), ['Site', '1 · A', '2 · B'])
})
