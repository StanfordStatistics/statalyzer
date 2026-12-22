import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV } from '../src/data.js'
import { renameColumn, toggleColumnType } from '../src/column.js'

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
