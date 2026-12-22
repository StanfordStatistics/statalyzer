import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { resultCSV } from '../src/analysisTables.js'
import { plotFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { intervalTarget, intervalTable } from '../src/intervals.js'
import { cellPosition, restorePercentages, selectProportion } from '../src/proportions.js'
import { toggleStatistic } from '../src/statistics.js'
import { sampleTables } from '../src/summaryTables.js'

const data = parseCSV(
  'Group,Place\n' +
    'A,east\n'.repeat(30) +
    'A,west\n'.repeat(10) +
    'B,east\n'.repeat(20) +
    'B,west\n'.repeat(40) +
    'A,\n,west',
)
const penguins = parseCSV(readFileSync(new URL('../src/penguins.csv', import.meta.url), 'utf8'))
function view(source, key, c = {}, indices = filterIndices(source, [])) {
  return analyzeWorkspace(
    source,
    { ...plotFor(source, { x: 0, y: 1 }), statistics: [key], ...c },
    indices,
  )
}
function pick(a, row, col) {
  const [table] = sampleTables(a, a.indices)
  return intervalTarget(a, table, col, table.rows[row])
}
function comparison(a, cells) {
  const tables = sampleTables(a, a.indices, false, cells)
  return tables.find((table) => table.comparison)
}
function bounds(a, cells, row = 0, confidence = 0.95) {
  const table = comparison(a, cells)
  const target = intervalTarget(a, table, table.keys.indexOf('proportionDifference'), table.rows[row])
  assert.deepEqual(target, { key: 'proportionDifference' })
  return intervalTable(a, target, confidence, cells)
}
function close(actual, expected) {
  assert.equal(actual.length, expected.length)
  actual.forEach((value, i) =>
    assert.ok(
      Number.isFinite(value) && Math.abs(value - expected[i]) < 1e-8,
      value + ' differs from ' + expected[i],
    ),
  )
}

test('selecting a pair is descriptive, ordered, reversible, and uses full-precision percentages', () => {
  const a = view(data, 'percentX')
  const first = pick(a, 0, 1)
  const second = pick(a, 0, 2)
  assert.deepEqual(first, { key: 'percentX', group: 'A', outcome: 'east' })
  const one = selectProportion([], first)
  assert.equal(comparison(a, one), undefined)
  const cells = selectProportion(one, second)
  const table = comparison(a, cells)
  assert.deepEqual(table.headers, [
    'Place = east within Group = A (%)',
    'Place = east within Group = B (%)',
    'Difference (pp)',
  ])
  close(table.rows[0], [75, 100 / 3, 125 / 3])
  assert.deepEqual(parseCSV(resultCSV(table)).rows, table.rows)
  const result = bounds(a, cells)
  assert.equal(result.method, 'Unpooled z')
  // R prop.test(c(30,20),c(40,60),correct=FALSE)
  close(result.rows[0], [125 / 3, 23.71270791550714, 59.6206254178262])
  close(bounds(a, cells.toReversed()).rows[0], [-125 / 3, -59.6206254178262, -23.71270791550714])
  assert.deepEqual(selectProportion(cells, first), [second])
  assert.deepEqual(selectProportion(cells, second), [first])
  assert.deepEqual(selectProportion(one, first), [])
  const replacement = pick(a, 1, 2)
  assert.deepEqual(selectProportion(cells, replacement), [first, replacement])
  assert.equal(cellPosition(cells, { ...second }), 1)
  assert.deepEqual(selectProportion(cells, { ...first, key: 'percentTotal' }), [
    { ...first, key: 'percentTotal' },
  ])
})

test('two outcomes with a shared denominator use multinomial covariance', () => {
  const a = view(data, 'percentY')
  const cells = [pick(a, 0, 1), pick(a, 0, 2)]
  const result = bounds(a, cells)
  assert.equal(result.method, 'Multinomial z')
  close(result.rows[0], [20, -7.158057617828112, 47.158057617828113])
  assert.ok(bounds(a, cells, 0, 0.99).rows[0].at(-1) > result.rows[0].at(-1))
  const b = view(penguins, 'percentX')
  const selected = [pick(b, 0, 1), pick(b, 1, 1)]
  close(bounds(b, selected).rows[0], [-1200 / 152, -20.728012179741508, 4.938538495530984])
})

test('percentages of all pairs keep the full denominator even when both coordinates differ', () => {
  const a = view(data, 'percentTotal')
  const cells = [pick(a, 0, 1), pick(a, 1, 2)]
  close(comparison(a, cells).rows[0], [30, 40, -10])
  assert.equal(bounds(a, cells).method, 'Multinomial z')
  close(bounds(a, [pick(a, 0, 1), pick(a, 1, 1)]).rows[0], [20, 8.240216092759681, 31.759783907240326])
  const b = view(data, 'percentX')
  const contrast = bounds(b, [pick(b, 0, 1), pick(b, 1, 2)])
  close(contrast.rows[0], [100 / 12, -9.620625417826192, 26.287292084492865])
})

test('boundary percentages have conservative binomial bounds even at 100 minus zero', () => {
  const a = view(penguins, 'percentX')
  const result = bounds(a, [pick(a, 0, 1), pick(a, 0, 2)])
  // Differences of simultaneous bounds from two R binom.test calls at 97.5%.
  close(result.rows[0], [100 * (44 / 152 - 1), -79.01621454655439, -58.55601290036198])
  assert.match(result.method, /Bonferroni/)
  const [d, low, high] = bounds(a, [pick(a, 0, 2), pick(a, 0, 3)]).rows[0]
  assert.equal(d, 100)
  assert.ok(low < 100 && low > 0)
  assert.equal(high, 100)
})

test('comparison repeats within categorical combinations and retains missing denominators', () => {
  const source = parseCSV('X,Y,Site,Sex\nA,yes,S,F\nA,no,S,F\nB,yes,S,F\nA,no,N,F\nB,yes,N,M')
  const a = view(source, 'percentX', { facets: { col: 2 }, color: 3, shape: 3 })
  const cells = [pick(a, 0, 3), pick(a, 0, 4)]
  const table = comparison(a, cells)
  assert.deepEqual(
    table.rows.map((row) => row.slice(0, 5)),
    [
      ['S', 'F', 50, 100, -50],
      ['N', 'F', 0, null, null],
      ['N', 'M', null, 100, null],
    ],
  )
  assert.match(table.rows[1].at(-1), /observations/)
  assert.equal(intervalTarget(a, table, 4, table.rows[2]), null)
  const ci = bounds(a, cells)
  assert.equal(ci.rows.length, 3)
  assert.deepEqual(ci.rows[0].slice(0, 3), ['S', 'F', -50])
  assert.deepEqual(ci.rows[1].slice(2, 5), [null, null, null])
  assert.match(ci.rows[1].at(-1), /observations/)
})

test('the same categories survive changed row order, filtering, and a saved configuration', () => {
  const a = view(data, 'percentX')
  const proportions = [pick(a, 0, 1), pick(a, 0, 2)]
  const config = structuredClone({ ...a.c, proportions, interval: { key: 'proportionDifference' } })
  const b = view(data, 'percentX', config, a.indices.slice(20).reverse())
  const [table, result] = sampleTables(b, b.indices)
  assert.equal(table.rows[0][0], 'west')
  close(result.rows[0], [50, 100 / 3, 100 / 6])
  close(intervalTable(b, config.interval).rows[0].slice(0, 1), [100 / 6])
  const removed = toggleStatistic(b, 'percentX')
  assert.deepEqual(removed.proportions, [])
  assert.equal(removed.interval, null)
  assert.ok(!toggleStatistic(b, 'percentY').proportions)
  assert.equal(view(data, 'percentY').c.proportions, undefined)
})

test('sparse tables allow a pair on different pages, including equal values', () => {
  const source = parseCSV('X,Y\n' + Array.from({ length: 150 }, (_, i) => 'x' + i + ',y' + i).join('\n'))
  const a = view(source, 'percentTotal')
  const cells = [pick(a, 112, 2), pick(a, 1, 2)]
  assert.equal(cells[0].group, 'x112')
  assert.equal(cells[1].outcome, 'y1')
  close(comparison(a, cells).rows[0], [100 / 150, 100 / 150, 0])
  assert.equal(bounds(a, cells).rows[0][0], 0)
})

test('older outcome summaries reopen as two-way percentages with the original comparison order', () => {
  const a = view(data, 'proportion', {
    statistics: ['count', 'n', 'proportion'],
    compare: 'proportion',
    summaryPair: ['B', 'A'],
    event: 'east',
    interval: { key: 'proportionDifference' },
  })
  const restored = restorePercentages(a)
  assert.deepEqual(restored.statistics, ['percentX'])
  const b = view(data, 'percentX', restored)
  close(intervalTable(b, restored.interval).rows[0].slice(0, 1), [-125 / 3])
  assert.equal(a.c.compare, 'proportion')
  assert.equal(restored.compare, null)
})
