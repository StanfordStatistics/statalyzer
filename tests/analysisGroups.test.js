import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  analyze,
  analyzeWorkspace,
  filterIndices,
  regressionDiagnostics,
  setup,
} from '../src/analysis.js'
import { analysisTable, resultCSV, detailTable } from '../src/analysisTables.js'
import { parseCSV } from '../src/data.js'
import { plotFor, studyFor } from '../src/axes.js'
import { plotData } from '../src/plotData.js'

const penguins = parseCSV(readFileSync(new URL('../src/penguins.csv', import.meta.url), 'utf8'))

test('one group for each observed tuple across all facet pages, with no accidental key collisions', () => {
  const data = parseCSV(`Y,Row,Col,Color,Shape
2,A,B,C|D,E
3,A,B,C,D|E
7,A,B,C|D,E
9,A,B,C|D,
12,A,B,C|D,Missing
10,A,B,C|D,Missing (2)
11,B,B,C|D,E
13,B,D,C|D,E
0,A,X,A,A`)
  const c = {
    ...plotFor(data, { x: 0, y: -1 }),
    facets: { row: 1, col: 2 },
    color: 3,
    shape: 4,
    statistics: ['mean', 'min'],
  }
  const indices = filterIndices(data, [{ index: 0, op: 'gt', value: 0 }])
  const a = analyzeWorkspace(data, c, indices)
  const { headers, rows } = analysisTable(a, indices)
  assert.deepEqual(headers, ['Row', 'Col', 'Color', 'Shape', 'Mean', 'Minimum'])
  assert.deepEqual(
    rows.map((row) => row.slice(-3)),
    [
      ['E', 4.5, 2],
      ['D|E', 3, 3],
      ['Missing (3)', 9, 9],
      ['Missing', 12, 12],
      ['Missing (2)', 10, 10],
      ['E', 11, 11],
      ['E', 13, 13],
    ],
  )
  assert.equal(a.strata.byRow.get(2), 0)
  assert.equal(a.strata.byRow.has(8), false)
  const dedup = analyzeWorkspace(data, { ...c, color: 1, shape: 1 }, indices)
  assert.deepEqual(dedup.strata.columns, [1, 2])
  assert.deepEqual(
    dedup.strata.entries.map((e) => e.indices.length),
    [6, 1, 1],
  )
})

test('quantitative mappings do not divide the analysis, even when applied alongside a category', () => {
  const indices = filterIndices(penguins, [])
  const c = {
    ...plotFor(penguins, { x: 4, y: 5 }),
    facets: { row: 7, col: -1 },
    color: 2,
    size: 3,
    line: true,
  }
  const a = analyzeWorkspace(penguins, c, indices)
  assert.equal(a.strata, undefined)
  assert.deepEqual(a.fit, analyze(penguins, c, indices).fit)
  const grouped = analyzeWorkspace(penguins, { ...c, shape: 0 }, indices)
  assert.deepEqual(grouped.strata.columns, [0])
  assert.equal(grouped.strata.entries.length, 3)
  assert.equal(grouped.fit, undefined)
})

test('every model uses its own data and diagnostics keep interleaved source rows aligned', () => {
  const indices = filterIndices(penguins, [])
  const plot = { ...plotFor(penguins, { x: 4, y: 5 }), facets: { row: -1, col: 1 }, color: 0, shape: 6 }
  const c = { ...studyFor(penguins, plot, 'regression'), test: true }
  const a = analyzeWorkspace(penguins, c, indices)
  assert.equal(a.r.n, 342)
  assert.equal(a.r.estimate, undefined)
  const table = analysisTable(a, indices)
  assert.equal(table.rows.length, 13)
  const csv = resultCSV(table)
  assert.deepEqual(parseCSV(csv).rows, table.rows)
  const d = regressionDiagnostics(a)
  assert.equal(d.points.length, 341)
  const residualPlot = plotData(d, 'Residual plot')
  let count = 0
  for (const { values, indices, analysis: b } of a.strata.entries) {
    if (!b.r) {
      assert.equal(b.points.length, 1)
      assert.ok(!d.points.some((p) => p.i === b.points[0].i))
      continue
    }
    count++
    const separate = analyze(penguins, c, indices)
    assert.equal(b.r.estimate, separate.r.estimate)
    const row = table.rows.find((row) => values.every((v, i) => row[i] === v))
    assert.equal(row[table.headers.indexOf('P-value')], separate.r.pValue)
    for (const [i, p] of b.points.entries()) {
      const j = d.points.findIndex((q) => q.i === p.i)
      assert.equal(residualPlot.x[j], separate.r.fitted[i])
      assert.equal(residualPlot.y[j], separate.r.residuals[i])
    }
  }
  assert.equal(count, 12)
})

test('events and expected-count probabilities stay aligned across groups with absent levels', () => {
  const data = parseCSV('Result,Group\npass,A\nfail,A\nfail,B\nfail,B')
  const indices = filterIndices(data, [])
  const run = (method, extras = {}) =>
    analyzeWorkspace(data, { ...setup(data, method, { y: 0 }), color: 1, ...extras }, indices)
  const prop = run('oneProp')
  assert.deepEqual(
    prop.strata.entries.map((e) => e.analysis.r.estimate),
    [0.5, 0],
  )
  const goodness = run('gof', { probText: '0.75 0.25' })
  assert.deepEqual(goodness.strata.entries[1].analysis.r.observed, [0, 2])
  assert.deepEqual(goodness.strata.entries[1].analysis.r.expected, [1.5, 0.5])
})

test('Welch inference holds the same contrast across groups and reports groups missing one arm', () => {
  const data = parseCSV(
    'Value,Arm,Site\n2,A,N\n3,B,S\n1,A,N\n8,B,N\n8,A,S\n1,B,N\n8,B,S\n3,A,S\n2,A,W\n7,A,W',
  )
  const indices = filterIndices(data, [])
  const plot = plotFor(data, { x: 1, y: 0 })
  const c = { ...studyFor(data, plot, 'twoT'), shape: 2, reverse: true }
  const a = analyzeWorkspace(data, c, indices)
  const { headers, rows } = analysisTable(a, indices)
  assert.ok(headers.includes('Mean difference (B − A)'))
  assert.deepEqual(
    rows.map((row) => row.slice(0, 3)),
    [
      ['N', 4, 3],
      ['S', 4, 0],
      ['W', 2, null],
    ],
  )
  assert.match(rows[2].at(-1), /two different groups/)
})

test('download includes every result page and detailed tables identify the selected group', () => {
  const data = parseCSV(
    'Score,Site\n' +
      Array.from({ length: 112 }, (_, i) => [1, 7, 10].map((v) => v + ',Site ' + i).join('\n')).join(
        '\n',
      ),
  )
  const indices = filterIndices(data, [])
  const a = analyzeWorkspace(data, { ...setup(data, 'oneT'), shape: 1 }, indices)
  const table = analysisTable(a, indices)
  const csv = resultCSV(table)
  const parsed = parseCSV(csv)
  assert.equal(parsed.rows.length, 112)
  assert.deepEqual(parsed.rows[111], table.rows[111])
  const selected = a.strata.entries[111].analysis
  assert.deepEqual(analysisTable(selected).rows, [table.rows[111]])
  const detail = detailTable(selected, selected.r.tables[0])
  assert.equal(detail.headers[0], 'Site')
  assert.equal(detail.rows[0][0], 'Site 111')
})
