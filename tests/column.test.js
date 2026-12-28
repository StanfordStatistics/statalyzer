import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV } from '../src/data.js'
import {
  regressionColumns,
  renameColumn,
  toggleColumnType,
  uniqueColumnName,
} from '../src/column.js'
import { analyzeWorkspace, filterIndices, setup } from '../src/analysis.js'

test('type toggles preserve nulls, numeric zero, other columns and original worksheet', () => {
  const original = parseCSV('Age,Town\n0,X\n1.5,Y\nNA,Z\n-3.2e-3,A')
  const data = structuredClone(original)
  const asLabels = toggleColumnType(data, 0)
  assert.equal(asLabels.columns[0].type, 'category')
  assert.deepEqual(asLabels.rows, [
    ['0', 'X'],
    ['1.5', 'Y'],
    [null, 'Z'],
    ['-0.0032', 'A'],
  ])
  assert.deepEqual(data, original)
  assert.deepEqual(toggleColumnType(asLabels, 0), original)
  assert.equal(asLabels.columns[0].type, 'category')
})

test('numeric labels become finite numbers only if the entire column converts', () => {
  const data = parseCSV('Code\n007\n-4.2\n.5\n+1e2\nnull')
  assert.equal(data.columns[0].type, 'category')
  const result = toggleColumnType(data, 0)
  assert.equal(result.columns[0].type, 'number')
  assert.deepEqual(result.rows, [[7], [-4.2], [0.5], [100], [null]])
})

test('invalid values past page one prevent the whole conversion and identify the original row', () => {
  for (const invalid of ['3 units', 'Infinity', '1e500', '0x2a']) {
    const data = parseCSV('Score\n' + '1\n'.repeat(151) + invalid)
    const original = structuredClone(data)
    assert.throws(() => toggleColumnType(data, 0), /Score.*cannot be quantitative.*Row 152/)
    assert.deepEqual(data, original)
  }
})

test('renaming trims names and preserves column order, types and all row references', () => {
  const data = parseCSV('Group,Mass\nX,10\nY,11')
  const result = renameColumn(data, 1, ' Weight ')
  assert.deepEqual(result.columns, [
    { name: 'Group', type: 'category' },
    { name: 'Weight', type: 'number' },
  ])
  assert.equal(result.rows, data.rows)
  assert.equal(data.columns[1].name, 'Mass')
  assert.equal(renameColumn(data, 1, ' Mass '), data)
  assert.throws(() => renameColumn(data, 1, '  '), /Enter a column name/)
  assert.throws(() => renameColumn(data, 1, ' Group '), /already has that name/)
})

const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length

test('unique names add a counter', () => {
  const columns = [{ name: 'R' }, { name: 'R (2)' }]
  assert.equal(uniqueColumnName(columns, 'R'), 'R (3)')
  assert.equal(uniqueColumnName(columns, 'S'), 'S')
})

test('saved residuals and fitted values follow source rows past filters and missing values', () => {
  const data = parseCSV('Y,X,G\n1,1,A\n3,2,A\nNA,3,A\n4,4,B\n9,5,B\n8,6,B\n20,7,C')
  const c = { ...setup(data, 'regression', { y: 0, x: 1, keepRoles: true }), y: 0, x: 1 }
  const indices = filterIndices(data, [{ index: 0, op: 'lt', value: 15 }])
  const a = analyzeWorkspace(data, c, indices)
  const residuals = regressionColumns(data, a, 'residuals')
  const fitted = regressionColumns(data, a, 'fitted')
  assert.equal(residuals.columns.at(-1).name, 'Residual: Y ~ X')
  assert.equal(fitted.columns.at(-1).name, 'Fitted: Y ~ X')
  const e = residuals.rows.map((r) => r.at(-1))
  const f = fitted.rows.map((r) => r.at(-1))
  assert.equal(e[2], null)
  assert.equal(e[6], null)
  assert.equal(f[6], null)
  for (const i of [0, 1, 3, 4, 5]) assert.ok(Math.abs(e[i] + f[i] - data.rows[i][0]) < 1e-9)
  assert.ok(Math.abs(mean([0, 1, 3, 4, 5].map((i) => e[i]))) < 1e-9)
  assert.equal(uniqueColumnName(residuals.columns, 'Residual: Y ~ X'), 'Residual: Y ~ X (2)')
})

test('grouped fits save each group\'s own residuals', () => {
  const data = parseCSV('Y,X,G\n1,1,A\n3,2,A\n2,3,A\n14,4,B\n9,5,B\n18,6,B\n11,7,B')
  const c = { ...setup(data, 'regression', { y: 0, x: 1, keepRoles: true }), y: 0, x: 1, color: 2 }
  const indices = filterIndices(data, [])
  const a = analyzeWorkspace(data, c, indices)
  const saved = regressionColumns(data, a, 'residuals')
  assert.equal(saved.columns.at(-1).name, 'Residual: Y ~ X, by G')
  const e = saved.rows.map((r) => r.at(-1))
  assert.ok(e.every(Number.isFinite))
  assert.ok(Math.abs(mean(e.slice(0, 3))) < 1e-9)
  assert.ok(Math.abs(mean(e.slice(3))) < 1e-9)
})
