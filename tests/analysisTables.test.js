import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeWorkspace, filterIndices, setup } from '../src/analysis.js'
import { analysisTable } from '../src/analysisTables.js'
import { plotFor } from '../src/axes.js'
import { parseCSV, toCSV } from '../src/data.js'

function run(data, config, full = false) {
  const indices = filterIndices(data, [])
  const analysis = analyzeWorkspace(data, config, indices)
  assert.ifError(analysis.error)
  const table = analysisTable(analysis, indices, { full })
  const { headers, keys, rows, entryIndices } = table
  assert.equal(new Set(headers).size, headers.length)
  assert.equal(headers.length, keys.length)
  assert.equal(entryIndices.length, rows.length)
  for (const row of rows) {
    assert.equal(row.length, headers.length)
    assert.ok(
      row.every(
        (v) => v === null || typeof v === 'string' || (typeof v === 'number' && !Number.isNaN(v)),
      ),
    )
  }
  return table
}

const classData = parseCSV(
  'X,Y,Group,Outcome,Class,Seat\n1,2,B,yes,E,N\n2,4,B,no,E,S\n3,6,A,yes,E,S\n5,,A,no,W,N\n5,5,B,no,W,N\n5,9,A,no,W,N',
)

test('no descriptive output until requested, then only selected columns in the requested order', () => {
  const config = { ...plotFor(classData, { x: 0, y: -1 }), color: 4, shape: 5 }
  assert.deepEqual(run(classData, config).rows, [])
  const table = run(classData, { ...config, statistics: ['max', 'mean'] })
  assert.deepEqual(table.headers, ['Class', 'Seat', 'Maximum', 'Mean'])
  assert.deepEqual(table.keys, [null, null, 'max', 'mean'])
  assert.deepEqual(table.entryIndices, [0, 1, 2])
  assert.deepEqual(table.rows, [
    ['E', 'N', 1, 1],
    ['E', 'S', 3, 2.5],
    ['W', 'N', 5, 5],
  ])
  const full = run(classData, config, true)
  assert.ok(full.keys.includes('median'))
  assert.ok(!full.keys.includes('variance'))
  assert.equal(full.rows[0][full.keys.indexOf('sd')], null)
  assert.match(full.rows[0].at(-1), /two observations/)
})

test('selected event and denominator stay fixed for zero successes, comparison order follows the controls', () => {
  const config = {
    ...plotFor(classData, { x: 2, y: 3 }),
    facets: { row: 4, col: -1 },
    event: 'yes',
    statistics: ['count', 'n', 'proportion'],
    compare: 'proportion',
    summaryPair: ['A', 'B'],
  }
  const table = run(classData, config)
  assert.deepEqual(table.headers, [
    'Class',
    'Group',
    'Outcome',
    'Proportion (%)',
    'Proportion difference (A − B) (pp)',
  ])
  assert.deepEqual(table.rows, [
    ['E', 'B', 'yes', 50, null],
    ['E', 'A', 'yes', 100, 50],
    ['W', 'B', 'yes', 0, null],
    ['W', 'A', 'yes', 0, 0],
  ])
  assert.deepEqual(table.entryIndices, [0, 0, 1, 1])
  assert.equal(run(classData, config, true).rows.length, 8)
  const sizes = run(classData, { ...config, statistics: ['n'] })
  assert.deepEqual(sizes.headers, [])
  assert.deepEqual(sizes.rows, [])
  const one = run(classData, {
    ...plotFor(classData, { x: 3, y: -1 }),
    color: 4,
    statistics: ['proportion'],
  })
  assert.deepEqual(one.rows, [
    ['E', 'no', 100 * (1 / 3)],
    ['E', 'yes', 100 * (2 / 3)],
    ['W', 'no', 100],
    ['W', 'yes', 0],
  ])
})

test('a missing comparison group reports its status while keeping descriptive results', () => {
  const config = {
    ...plotFor(classData, { x: 1, y: 2 }),
    color: 5,
    statistics: ['median'],
    compare: 'median',
    summaryPair: ['B', 'A'],
  }
  const table = run(classData, config)
  assert.equal(table.headers[3], 'Median difference (B − A)')
  assert.equal(table.rows[0][3], -5.5)
  const sparse = run(classData, { ...config, shape: 4 })
  assert.equal(sparse.rows[0][3], 2)
  assert.equal(sparse.rows[0][4], null)
  assert.match(sparse.rows[0].at(-1), /Both comparison groups/)
})

test('line, coefficients and comparison design honor separate choices and incomplete rows', () => {
  const config = { ...plotFor(classData, { x: 0, y: 1 }), color: 4, line: true }
  const table = run(classData, config)
  assert.deepEqual(table.headers, ['Class', 'Regression line', 'Status'])
  assert.deepEqual(table.rows[0], ['E', 'ŷ = 0 + 2x', null])
  assert.equal(table.rows[1][1], null)
  assert.match(table.rows[1][2], /distinct X/)
  const more = run(classData, { ...config, statistics: ['slope', 'intercept', 'correlation'] })
  assert.deepEqual(more.rows[0].slice(1, 4), [2, 0, 1])
  const full = run(classData, config, true)
  assert.deepEqual(
    full.rows.map((row) => row.slice(0, 2)),
    [
      ['E', 'X'],
      ['E', 'Y'],
      ['W', 'X'],
      ['W', 'Y'],
    ],
  )
  const data = parseCSV('Before,After,Group\n2,4,A\n3,,A\n4,,B\n,8,B')
  const comparison = { ...plotFor(data, { x: 0, y: 1 }), color: 2, statistics: ['difference'] }
  assert.deepEqual(run(data, { ...comparison, design: 'independent' }).rows, [
    ['A', 1.5],
    ['B', 4],
  ])
  const paired = run(data, { ...comparison, design: 'paired' })
  assert.equal(paired.rows[0][1], 2)
  assert.equal(paired.rows[1][1], null)
  assert.match(paired.rows[1].at(-1), /complete observations/)
})

test('inference keeps failed rows and full-precision CSV values, without unrequested tests', () => {
  const data = parseCSV('Value,Class\n4,A\n1,B\n3,B\n7,B')
  const config = { ...setup(data, 'oneT'), shape: 1, test: false }
  const table = run(data, config)
  assert.equal(table.headers.includes('P-value'), false)
  assert.equal(table.headers.includes('t statistic'), false)
  assert.equal(table.headers.includes('Null value'), false)
  assert.deepEqual(table.rows[0].slice(0, 3), ['A', 1, null])
  assert.match(table.rows[0].at(-1), /at least two/)
  assert.equal(table.rows[1][2], 11 / 3)
  const tested = run(data, { ...config, test: true })
  const p = tested.rows[1][tested.headers.indexOf('P-value')]
  assert.ok(p > 0 && p < 1)
  const roundTrip = parseCSV(
    toCSV({ columns: tested.headers.map((name) => ({ name })), rows: tested.rows }),
  )
  assert.deepEqual(roundTrip.rows, tested.rows)
  const failed = run(data, { ...config, test: true, method: 'oneZ' })
  assert.ok(failed.rows.every((row) => /positive/.test(row.at(-1))))
  assert.ok(failed.headers.every((name) => !name.includes('undefined')))
})

test('a perfect fit, a model with uncertainty and a failed regression share one schema', () => {
  const data = parseCSV(
    'X,Y,T,Group\n1,2,2,A\n2,4,4,A\n3,6,3,A\n4,8,1,A\n1,3,1,B\n2,2,3,B\n3,4,1,B\n5,9,2,B\n7,7,1,C',
  )
  const { rows, headers } = run(data, {
    ...setup(data, 'regression', { y: 1 }),
    color: 3,
    extras: [2],
    test: true,
  })
  const [exact, ordinary, failed] = rows
  assert.deepEqual(exact.slice(0, 5), ['A', 4, 2, null, null])
  assert.equal(exact[headers.indexOf('P-value')], null)
  assert.match(exact.at(-1), /fits exactly/)
  assert.ok(ordinary[headers.indexOf('P-value')] > 0)
  assert.ok(ordinary[headers.indexOf('Slope (T)')] < 0)
  assert.equal(ordinary.at(-1), null)
  assert.deepEqual(failed.slice(0, 3), ['C', 1, null])
  assert.match(failed.at(-1), /more rows/)
})

test('all supported procedures export their own result, units, and requested evidence', () => {
  const data = parseCSV(
    'X,Y,Group,Outcome\n1,2,B,no\n2,4,B,no\n5,7,A,no\n4,3,A,yes\n5,8,B,yes\n6,4,B,no\n7,9,A,yes\n9,11,A,yes',
  )
  const methods = {
    oneT: 'Mean',
    oneZ: 'Mean',
    pairedT: 'Mean difference (Y − X)',
    twoT: 'Mean difference (A − B)',
    bootstrap: 'Mean',
    bootstrapDiff: 'Mean difference (A − B)',
    permutation: 'Mean difference (A − B)',
    regression: 'Slope',
    correlation: 'Correlation (r)',
    anova: 'F statistic',
    oneProp: 'Proportion (%)',
    twoProp: 'Proportion difference (A − B) (pp)',
    binomial: 'Proportion (%)',
    chiSquare: 'χ² statistic',
    gof: 'χ² statistic',
  }
  for (const [method, header] of Object.entries(methods)) {
    const prop = ['oneProp', 'twoProp', 'binomial', 'chiSquare', 'gof'].includes(method)
    const config = {
      ...setup(data, method, { y: prop ? 3 : 1 }),
      success: 'yes',
      reverse: true,
      sigma: 2,
      test: true,
    }
    const table = run(data, config)
    const row = Object.fromEntries(table.headers.map((name, i) => [name, table.rows[0][i]]))
    assert.equal(row.n, 8, method)
    assert.equal(typeof row[header], 'number', method)
    assert.equal('P-value' in row, !method.startsWith('bootstrap'), method)
    if (method === 'twoProp') {
      assert.equal(row[header], 50)
      assert.equal(row['Successes (A)'], 3)
      assert.equal(row['Proportion (%) (B)'], 25)
    }
    if (['oneProp', 'binomial'].includes(method)) assert.equal(row[header], 50)
    if (['chiSquare', 'gof', 'permutation', 'anova'].includes(method)) continue
    assert.ok(
      table.headers.some((name) => name.startsWith('95% CI lower')),
      method,
    )
    const interval = run(data, { ...config, test: false })
    assert.ok(
      interval.headers.every((name) => !/P-value|statistic|[Nn]ull/.test(name)),
      method,
    )
  }
})

test('sparse frequency tables retain zero percentages for the chosen event without quadratic output', () => {
  const data = parseCSV(
    'Event,ID\n' + Array.from({ length: 150 }, (_, i) => 'e' + i + ',id' + i).join('\n'),
  )
  const table = run(data, {
    ...plotFor(data, { x: 0, y: -1 }),
    statistics: ['proportion'],
    event: 'e17',
    shape: 1,
  })
  assert.equal(table.rows.length, 299)
  assert.equal(table.rows.filter(([, event, n]) => event === 'e17' && !n).length, 149)
})
