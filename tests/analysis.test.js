import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseCSV } from '../src/data.js'
import { analyze, buckets, filterIndices, methods, setup } from '../src/analysis.js'

const penguins = parseCSV(readFileSync(new URL('../src/penguins.csv', import.meta.url), 'utf8'))

function run(data, method, changes = {}, filters = []) {
  const config = { ...setup(data, method), ...changes }
  const analysis = analyze(data, config, filterIndices(data, filters))
  assert.equal(analysis.error, undefined, method + ' — ' + analysis.error)
  return analysis
}

function close(actual, expected, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, received ${actual}`)
}

test('each method starts with suitable columns in the sample', () => {
  for (const method of Object.keys(methods)) {
    // Known population SD is supplied by the user, never estimated from the data.
    const { r } = run(penguins, method, method === 'oneZ' ? { sigma: 5 } : {})
    assert.ok(r.n > 0, method)
    if (r.pValue != null) assert.ok(r.pValue >= 0 && r.pValue <= 1, method)
    if (r.ci) assert.ok(r.ci[0] <= r.ci[1], method)
  }
})

test('a missing known SD or reuse of one variable for both roles prompts a correction', () => {
  const data = parseCSV('Score,Delay\n4,2\n6,8\n2,3')
  const rows = filterIndices(data, [])
  const z = analyze(data, setup(data, 'oneZ'), rows)
  assert.match(z.error, /standard deviation|SD/i)
  const paired = analyze(data, { ...setup(data, 'pairedT'), x: 0, y: 0 }, rows)
  assert.match(paired.error, /different variable/i)
})

test('the penguin walkthrough keeps the estimate and interval fixed as the null moves', () => {
  const y = penguins.columns.findIndex((c) => c.name === 'body_mass_g')
  const { total, xName, r } = run(penguins, 'twoT', { y })
  assert.equal(xName, 'sex')
  assert.equal(total - r.n, 11)
  assert.deepEqual(
    r.tables[0].rows.map((row) => row.slice(0, 2)),
    [
      ['male', 168],
      ['female', 165],
    ],
  )
  close(r.estimate, 683.411797)
  close(r.ci[0], 526.245332)
  close(r.ci[1], 840.578262)
  assert.ok(r.pValue < 0.001)

  const moved = run(penguins, 'twoT', { y, nullValue: 600 }).r
  assert.equal(moved.estimate, r.estimate)
  assert.deepEqual(moved.ci, r.ci)
  close(moved.pValue, 0.297218)

  const swapped = run(penguins, 'twoT', { y, reverse: true }).r
  assert.deepEqual(swapped.groups, ['female', 'male'])
  assert.equal(swapped.estimate, -r.estimate)
  assert.deepEqual(swapped.ci, [-r.ci[1], -r.ci[0]])
  assert.equal(swapped.pValue, r.pValue)

  const greater = run(penguins, 'twoT', { y, nullValue: 600, alternative: 'greater' }).r
  close(greater.pValue, moved.pValue / 2)
  assert.equal(greater.ci[1], Infinity)
  const wider = run(penguins, 'twoT', { y, nullValue: 600, confidence: 0.99 }).r
  assert.ok(wider.ci[0] < moved.ci[0] && wider.ci[1] > moved.ci[1])
  assert.equal(wider.pValue, moved.pValue)
})

test('independent columns retain unmatched cells while paired measurements require a complete row', () => {
  const data = parseCSV('Before,After\n,4\n12,9\n20,\n8,7\n10,6')
  const { total, r } = run(data, 'twoT', { wide: true, y: 0, x: 1 })
  assert.equal(total, 10)
  assert.equal(r.n, 8)
  assert.deepEqual(r.groups, ['Before', 'After'])
  assert.equal(r.estimate, 6)
  const swapped = run(data, 'twoT', { wide: true, y: 1, x: 0 })
  assert.equal(swapped.r.estimate, -6)

  const paired = run(data, 'pairedT')
  assert.equal(paired.total, 5)
  assert.deepEqual(
    paired.points.map((p) => p.i),
    [1, 3, 4],
  )
  assert.equal(paired.r.n, 3)
  close(paired.r.estimate, 8 / 3)
})

test('combined filters preserve source indices and distinguish omitted values from filtered rows', () => {
  const data = parseCSV('Site,Score,Day\nEast,2,1\nWest,7,2\nEast,,3\nEast,0,4\nNortheast,4,5')
  const filters = [
    { index: 0, op: 'contains', value: 'EAST' },
    { index: 2, op: 'ge', value: '2' },
  ]
  const a = run(data, 'explore', { y: 1 }, filters)
  assert.equal(a.total, 3)
  assert.deepEqual(
    a.points.map((p) => p.i),
    [3, 4],
  )
  assert.equal(a.r.stats.mean, 2)
  const missing = filterIndices(data, [{ index: 1, op: 'missing' }])
  assert.deepEqual(missing, [2])
  assert.match(analyze(data, a.c, missing).error, /no complete/i)
  assert.match(analyze(data, a.c, []).error, /no rows/i)
})

test('color labels keep missing values in the fit while a missing predictor excludes the row', () => {
  const data = parseCSV('Y,X,Color,Z\n5,1,blue,3\n4,2,,\n9,3,blue,2\n9,4,red,0\n17,5,,6\n,6,blue,1')
  const plain = run(data, 'regression')
  const colored = run(data, 'regression', { color: 2 })
  assert.equal(plain.r.n, 5)
  assert.deepEqual(
    colored.points.map((p) => p.color),
    ['blue', null, 'blue', 'red', null],
  )
  assert.deepEqual(colored.r, plain.r)
  const multiple = run(data, 'regression', { color: 2, extras: [3] })
  assert.deepEqual(
    multiple.points.map((p) => p.i),
    [0, 2, 3, 4],
  )
  assert.equal(multiple.r.n, 4)
})

test('group summaries use interpolated quartiles, sample SD and a weighted overall mean', () => {
  const data = parseCSV('Value,Group\n0,A\n2,A\n4,A\n6,B')
  const { r } = run(data, 'grouped')
  assert.deepEqual(r.byGroup[0], [
    'A',
    { n: 3, mean: 2, sd: 2, min: 0, q1: 1, median: 2, q3: 3, max: 4, iqr: 2 },
  ])
  assert.equal(r.byGroup[1][1].sd, null)
  assert.equal(r.stats.mean, 3)
  assert.equal(r.stats.q1, 1.5)
  assert.equal(r.stats.q3, 4.5)
  close(r.stats.sd, Math.sqrt(20 / 3))
  assert.deepEqual(
    buckets([0, 2, 4, 6], 3).map((b) => b.n),
    [1, 1, 2],
  )
  assert.deepEqual(
    buckets([5, 5, 5], 3).map((b) => b.n),
    [3],
  )
})

test('contingency counts, row percentages and event proportions share one set of complete cases', () => {
  const data = parseCSV('Event,Group\nyes,A\nno,B\nyes,B\nyes,A\n,A\nno,')
  const { r } = run(data, 'counts')
  assert.equal(r.n, 4)
  assert.deepEqual(r.tables[0].rows, [
    ['A', 2, 0],
    ['B', 1, 1],
  ])
  assert.deepEqual(r.tables[1].rows, [
    ['A', '100%', '0%'],
    ['B', '50%', '50%'],
  ])
  const event = run(data, 'twoProp', { y: 0, x: 1, success: 'no' }).r
  assert.equal(event.n, r.n)
  assert.equal(event.estimate, -0.5)
})

test('a comparison can name a pair without changing the entire worksheet or confusing exclusions', () => {
  const base = setup(penguins, 'twoT', { y: 5, x: 0, keepRoles: true })
  const indices = filterIndices(penguins, [])
  const start = analyze(penguins, base, indices)
  assert.match(start.error, /two groups/)
  assert.deepEqual(start.choices, ['Adelie', 'Gentoo', 'Chinstrap'])
  const first = analyze(penguins, { ...base, pair: ['Adelie', 'Gentoo'] }, indices)
  assert.equal(first.r.n, 274)
  assert.equal(first.omitted, 68)
  assert.equal(first.missing, 2)
  assert.equal(first.total, 344)
  close(first.r.estimate, -1375.354, 0.001)
  const reverse = analyze(penguins, { ...base, pair: ['Adelie', 'Gentoo'], reverse: true }, indices)
  assert.equal(reverse.r.estimate, -first.r.estimate)
  assert.deepEqual(reverse.r.groups, ['Gentoo', 'Adelie'])
})

test('removing a first record does not change the sign convention or the target event', () => {
  const data = parseCSV('Group,Score,Pass\nA,,yes\nB,4,no\nB,6,no\nA,12,no\nA,18,no')
  const first = run(data, 'twoT')
  assert.deepEqual(first.r.groups, ['A', 'B'])
  assert.equal(first.r.estimate, 10)
  const result = run(data, 'binomial', { y: 2 }, [{ index: 1, op: 'present' }])
  assert.equal(result.r.success, 'yes')
  assert.equal(result.r.estimate, 0)
})
