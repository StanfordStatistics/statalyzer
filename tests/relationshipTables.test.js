import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { plotFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { resultCSV } from '../src/analysisTables.js'
import { relationshipTables } from '../src/relationshipTables.js'
import { plotData } from '../src/plotData.js'

function tables(text, keys, { axes = { x: 0, y: 1 }, filters = [], ...options } = {}) {
  const data = parseCSV(text)
  const indices = filterIndices(data, filters)
  const config = { ...plotFor(data, axes), ...options, statistics: keys }
  const a = analyzeWorkspace(data, config, indices)
  assert.ifError(a.error)
  const result = relationshipTables(a, indices, keys)
  for (const { headers, keys, rows, entryIndices } of result) {
    assert.equal(headers.length, new Set(headers).size)
    assert.equal(keys.length, headers.length)
    assert.equal(entryIndices.length, rows.length)
    assert.ok(rows.every((row) => row.length === headers.length))
    assert.ok(!headers.includes('P-value'))
  }
  return result
}

const observations = 'Course,Passed\nA,yes\nA,yes\nA,no\nB,yes\nC,no\nC,no\nB,\n,yes'
const measurements = 'Group,Score\nA,1\nA,3\nB,4\nB,5\nB,6\n,100\nC,'

test('relationship tables are opt-in and specific to the variable types', () => {
  assert.deepEqual(tables(observations, []), [])
  assert.deepEqual(tables(observations, ['mean', 'count', 'etaSquared']), [])
  assert.deepEqual(tables(measurements, ['mean', 'cramersV', 'jointCount']), [])
})

test('two-way percentages use complete pairs, distinct denominators and zero cells', () => {
  const [byColumn, byRow, joint] = tables(observations, ['percentX', 'percentY', 'percentTotal'])
  assert.deepEqual(byRow.displayHeaders, ['Passed', 'A (%)', 'B (%)', 'C (%)'])
  assert.deepEqual(byRow.keys, [null, 'percentY', 'percentY', 'percentY'])
  assert.deepEqual(byRow.rows, [
    ['yes', 200 / 3, 100 / 3, 0],
    ['no', 100 / 3, 0, 200 / 3],
  ])
  assert.deepEqual(byColumn.rows, [
    ['yes', 200 / 3, 100, 0],
    ['no', 100 / 3, 0, 100],
  ])
  assert.deepEqual(joint.rows, [
    ['yes', 200 / 6, 100 / 6, 0],
    ['no', 100 / 6, 0, 200 / 6],
  ])
  assert.equal(byRow.title, 'Course · % within Passed')
  assert.equal(byColumn.title, 'Passed · % within Course')
  assert.equal(joint.title, 'Course by Passed · % of all pairs')
  assert.match(resultCSV(joint), /Course = A \(% of all pairs\)/)
  assert.match(resultCSV(byRow), /Course = B \(% of row\)/)
  assert.match(resultCSV(byColumn), /Course = B \(% of column\)/)
  assert.deepEqual(parseCSV(resultCSV(joint)).rows, joint.rows)
})

test('the table preserves heatmap positions and label order on both axis orientations', () => {
  const data = parseCSV('X,Y\nB,no\nA,yes\nA,yes\nC,yes\nC,no')
  const indices = filterIndices(data, [])
  for (const axes of [
    { x: 0, y: 1 },
    { x: 1, y: 0 },
  ]) {
    const a = analyzeWorkspace(data, plotFor(data, axes), indices)
    const d = plotData(a, 'Heatmap')
    const [table] = relationshipTables(a, indices, ['percentTotal'])
    assert.deepEqual(
      table.displayHeaders.slice(1),
      d.labels.map((name) => name + ' (%)'),
    )
    assert.deepEqual(
      table.rows.map((row) => row[0]),
      d.rowLabels,
    )
    for (const { i, j, n } of d.cells) assert.equal(table.rows[j][i + 1], (100 * n) / indices.length)
  }
})

test('only percentages are available even when older notebooks request other summaries', () => {
  assert.deepEqual(tables(observations, ['cramersV', 'jointCount', 'count', 'n']), [])
  assert.deepEqual(tables(measurements, ['etaSquared', 'n']), [])
  const [filtered] = tables(observations, ['percentTotal'], {
    filters: [{ index: 0, op: 'ne', value: 'A' }],
  })
  assert.equal(
    filtered.rows.flatMap((row) => row.slice(1)).reduce((s, v) => s + v, 0),
    100,
  )
})

test('cross-tabs use local margins in every observed grouping combination', () => {
  const text =
    'X,Y,Site,Team\nA,yes,North,R\nB,no,North,R\nA,yes,North,G\nB,yes,North,G\nA,,East,R\nB,no,,R'
  const [p, byColumn] = tables(text, ['percentY', 'percentX'], {
    facets: { row: 2, col: -1 },
    color: 3,
    shape: 2,
  })
  assert.deepEqual(p.keys, [null, null, null, 'percentY', 'percentY', null])
  assert.deepEqual(p.displayHeaders, ['Site', 'Team', 'Y', 'A (%)', 'B (%)', 'Status'])
  assert.deepEqual(p.entryIndices, [0, 0, 1, 1, 2, 3, 3])
  assert.deepEqual(p.rows.slice(0, 4), [
    ['North', 'R', 'yes', 100, 0, null],
    ['North', 'R', 'no', 0, 100, null],
    ['North', 'G', 'yes', 50, 50, null],
    ['North', 'G', 'no', null, null, null],
  ])
  assert.match(p.rows[4].at(-1), /No complete pairs/)
  assert.deepEqual(p.rows[6], ['Missing', 'R', 'no', 0, 100, null])
  assert.deepEqual(byColumn.rows[3], ['North', 'G', 'no', 0, 0, null])
  assert.deepEqual(byColumn.rows[6], ['Missing', 'R', 'no', null, 100, null])
})

test('large cross-tabs use a sparse list of observed percentages', () => {
  const text = 'X,Y\n' + Array.from({ length: 150 }, (_, i) => 'x' + i + ',y' + i).join('\n')
  const [p] = tables(text, ['percentTotal'])
  assert.match(p.title, /Observed combinations only/)
  assert.equal(p.rows.length, 150)
  assert.deepEqual(p.rows[125], ['x125', 'y125', 100 / 150])
})
