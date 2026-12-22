import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV } from '../src/data.js'
import { channels, encodingError, scalesFor } from '../src/encodings.js'

const data = parseCSV('Group,Score\nExcluded,900\nB,0\nA,-2\nB,2\nMissing,\n,0')
const points = [2, 1, 3, 4, 5].map((i) => ({ i }))
const c = { color: 0, size: 1, shape: 0 }

test('color accepts either type, size requires numbers and shape requires categories', () => {
  for (const role of channels) {
    assert.equal(encodingError(data, role, c[role]), null)
    assert.equal(encodingError(data, role, -1), null)
  }
  assert.equal(encodingError(data, 'color', 1), null)
  assert.match(encodingError(data, 'size', 0), /quantitative/)
  assert.match(encodingError(data, 'shape', 1), /categorical/)
  assert.deepEqual(scalesFor({ data, points, c: { color: -1 } }), {})
})

test('scales use source indices, only plotted rows, and distinct labels for literal Missing', () => {
  const scales = scalesFor({ data, points, c })
  for (const role of ['color', 'shape']) {
    const { name, entries, get } = scales[role]
    assert.equal(name, 'Group')
    assert.deepEqual(
      entries.map((e) => e.label),
      ['A', 'B', 'Missing', 'Missing (2)'],
    )
    assert.deepEqual(
      [2, 1, 4, 5].map(get),
      entries.map((e) => e.value),
    )
    assert.equal(get(1), get(3))
    assert.equal(new Set(entries.map((e) => e.value)).size, 4)
  }
})

test('size is linear in area and color changes continuously over the plotted range', () => {
  const { size, color } = scalesFor({ data, points, c: { ...c, color: 1 } })
  for (const scale of [size, color]) {
    assert.deepEqual(
      scale.entries.map((e) => e.label),
      ['-2', '0', '2', 'Missing'],
    )
    assert.deepEqual(
      [2, 1, 3, 4].map(scale.get),
      scale.entries.map((e) => e.value),
    )
    assert.equal(new Set(scale.entries.map((e) => e.value)).size, 4)
  }
  const [low, mid, high, missing] = [2, 1, 3, 4].map(size.get)
  assert.ok(0 < missing && missing < low && low < mid && mid < high)
  assert.ok(Math.abs(2 * mid ** 2 - low ** 2 - high ** 2) < 1e-10)
})

test('constant, missing-only and very wide quantitative scales give finite sizes', () => {
  for (const values of [
    [2, 2],
    [null, null],
    [5e-324, 5e-324],
    [-1e308, 1e308],
    [-Number.MAX_VALUE, Number.MAX_VALUE],
  ]) {
    const sample = { ...data, rows: values.map((n) => ['A', n]) }
    const { size } = scalesFor({ data: sample, c: { size: 1 }, points: [{ i: 0 }, { i: 1 }] })
    assert.equal(size.entries.length, values[0] === values[1] ? 1 : 3)
    assert.ok(size.entries.every(({ label }) => label === 'Missing' || Number.isFinite(Number(label))))
    assert.ok(size.entries.every(({ value }) => Number.isFinite(value) && value > 0))
  }
})

test('busy categories keep common levels and label the overflow without dropping any rows', () => {
  const values = [...'ABCDEFGHIJK', 'K', 'K', null]
  const many = { ...data, rows: values.map((s) => [s, 0]) }
  const rows = values.map((_, i) => ({ i }))
  const { color, shape } = scalesFor({ data: many, points: rows, c })
  for (const scale of [color, shape]) {
    assert.equal(scale.entries[0].label, 'K')
    assert.match(scale.entries.at(-2).label, /^Other /)
    assert.equal(scale.entries.at(-1).label, 'Missing')
    const legend = new Set(scale.entries.map((entry) => entry.value))
    assert.ok(rows.every(({ i }) => legend.has(scale.get(i))))
  }
})
