import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { resultCSV } from '../src/analysisTables.js'
import { plotFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { numericMeasures } from '../src/statistics.js'
import { individualTables } from '../src/individualTables.js'

const data = parseCSV('X,Y,Color,Day\n1,,red,Mon\n3,5,blue,Mon\n,7,red,Tue\n5,9,,Tue')
const indices = filterIndices(data, [])
const blank = analyzeWorkspace(data, plotFor(data, { x: -1, y: -1 }), indices)

test('individual statistics work before plotting and honor the column and measure selections', () => {
  assert.deepEqual(individualTables(blank, indices, null, []), [])
  assert.deepEqual(individualTables(blank, indices, [], ['mean']), [])
  assert.deepEqual(individualTables(blank, indices, [0], ['proportion']), [])
  assert.deepEqual(individualTables(blank, indices, [2], ['median', 'sd']), [])
  const [table] = individualTables(blank, indices, [1, 0, 1], ['median', 'n', 'missing', 'mode'])
  assert.deepEqual(table.headers, ['Variable', 'Median'])
  assert.deepEqual(table.keys, [null, 'median'])
  assert.deepEqual(table.rows, [
    ['Y', 7],
    ['X', 3],
  ])
})

test('one column can use a row that is missing on the other axis', () => {
  const a = analyzeWorkspace(data, plotFor(data, { x: 0, y: 1 }), indices)
  assert.equal(a.r.n, 2)
  const [numbers, levels] = individualTables(a, indices, null, ['mean', 'proportion'])
  assert.deepEqual(numbers.rows, [
    ['X', 3],
    ['Y', 7],
  ])
  assert.deepEqual(levels.headers, ['Variable', 'Category', 'Proportion (%)'])
  assert.deepEqual(levels.rows, [
    ['Color', 'red', 200 / 3],
    ['Color', 'blue', 100 / 3],
    ['Day', 'Mon', 50],
    ['Day', 'Tue', 50],
  ])
  for (const table of [numbers, levels]) {
    assert.deepEqual(parseCSV(resultCSV(table)).rows, table.rows)
    assert.equal(table.keys.length, table.headers.length)
  }
})

test('all quantitative choices use the sample SD and the worksheet quartile convention', () => {
  const keys = numericMeasures.map(([key]) => key)
  const [table] = individualTables(blank, indices, [0], keys)
  const values = Object.fromEntries(keys.map((key, i) => [key, table.rows[0][i + 1]]))
  assert.deepEqual(values, {
    mean: 3,
    median: 3,
    sd: 2,
    min: 1,
    q1: 2,
    q3: 4,
    max: 5,
  })
})

test('filtering and categorical mappings apply to every variable even in groups with no complete pairs', () => {
  const filtered = filterIndices(data, [{ index: 0, op: 'le', value: 3 }])
  const c = { ...plotFor(data, { x: 0, y: 1 }), color: 2, shape: 3 }
  const a = analyzeWorkspace(data, c, filtered)
  const [numbers, categories] = individualTables(a, filtered, [1, 3], ['mean', 'sd', 'proportion'])
  assert.deepEqual(numbers.headers.slice(0, 3), ['Color', 'Day', 'Variable'])
  assert.deepEqual(numbers.rows, [
    ['red', 'Mon', 'Y', null, null],
    ['blue', 'Mon', 'Y', 5, null],
  ])
  assert.deepEqual(categories.rows, [
    ['red', 'Mon', 'Day', 'Mon', 100],
    ['blue', 'Mon', 'Day', 'Mon', 100],
  ])
})

test('column names in group labels and empty category columns have unambiguous exports', () => {
  const source = parseCSV('Variable,Empty,X\nA,,0\nB,,1')
  const rows = filterIndices(source, [])
  const a = analyzeWorkspace(source, { ...plotFor(source, { x: 2, y: -1 }), color: 0 }, rows)
  assert.deepEqual(individualTables(a, rows, [1], ['proportion']), [])
  const [result] = individualTables(a, rows, [0], ['proportion'])
  assert.deepEqual(result.headers.slice(0, 2), ['Variable', 'Variable (2)'])
  assert.deepEqual(result.rows, [
    ['A', 'Variable', 'A', 100],
    ['B', 'Variable', 'B', 100],
  ])
})

test('frequency percentages use the observed values of each variable inside each group', () => {
  const c = { ...plotFor(data, { x: 0, y: 1 }), facets: { col: 3, row: -1 } }
  const a = analyzeWorkspace(data, c, indices)
  const [frequencies] = individualTables(a, indices, [2], ['proportion'])
  assert.deepEqual(frequencies.headers, ['Day', 'Variable', 'Category', 'Proportion (%)'])
  assert.deepEqual(frequencies.rows, [
    ['Mon', 'Color', 'red', 50],
    ['Mon', 'Color', 'blue', 50],
    ['Tue', 'Color', 'red', 100],
  ])
})
