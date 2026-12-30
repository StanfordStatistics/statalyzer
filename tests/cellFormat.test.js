import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { columnDigits, formatCell } from '../src/cellFormat.js'
import { parseCSV } from '../src/data.js'
import { evaluateFormula } from '../src/formula.js'

const show = (values) => {
  const digits = columnDigits(values)
  return values.map((v) => formatCell(v, digits))
}

test('data with up to two decimals are shown exactly, aligned within a column', () => {
  assert.deepEqual(show([2007, 2008, null]), ['2007', '2008', null])
  assert.deepEqual(show([39.1, 18, 40.3]), ['39.1', '18.0', '40.3'])
  assert.deepEqual(show([1234567.89, 0.5]), ['1234567.89', '0.50'])
  assert.deepEqual(show([null, null]), [null, null])
  assert.deepEqual(show([]), [])
})

test('decimals follow the spread of the column', () => {
  // A small spread around a large value keeps the rows distinguishable.
  assert.deepEqual(show([1000.12346, 1000.14346, 1000.16346]), ['1000.1235', '1000.1435', '1000.1635'])
  // One outlier does not hide the other values.
  assert.deepEqual(show([0.01234, 0.02345, 0.03456, 98765.4321]).slice(0, 2), ['0.0123', '0.0234'])
  assert.deepEqual(show([1000 / 3, 2000 / 3, -500 / 3]), ['333.33', '666.67', '-166.67'])
})

test('floating-point error, constants and tiny values are readable', () => {
  assert.deepEqual(show([0.1 + 0.2, 0.5]), ['0.3', '0.5'])
  assert.deepEqual(show([43.92192982456141, 43.92192982456141]), ['43.92', '43.92'])
  assert.deepEqual(show([0.0012345678, 0.0012345678]), ['0.001235', '0.001235'])
  assert.deepEqual(show([1.23456, -0.98765, 0.45678, 0.00000012345, 0]), [
    '1.235', '-0.988', '0.457', '1.23e-7', '0.000',
  ])
})

test('computed penguin columns are short and the data are unchanged', () => {
  const penguins = parseCSV(readFileSync(new URL('../src/penguins.csv', import.meta.url), 'utf8'))
  const logs = evaluateFormula(penguins, 'log(body_mass_g)').values
  const z = evaluateFormula(penguins, '(body_mass_g - mean(body_mass_g)) / sd(body_mass_g)').values
  const before = [...logs]
  assert.equal(show(logs)[0], '8.230')
  assert.equal(show(z)[0], '-0.563')
  assert.deepEqual(logs, before)
  penguins.columns.forEach((col, i) => {
    if (col.type !== 'number') return
    const values = penguins.rows.map((row) => row[i])
    show(values).forEach((text, r) => assert.equal(text == null ? null : Number(text), values[r]))
  })
})
