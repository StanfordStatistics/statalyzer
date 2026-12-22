import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV } from '../src/data.js'
import { analyze, filterIndices } from '../src/analysis.js'
import { plotFor } from '../src/axes.js'
import { facetsOf, partition, placeFacet, facetPage, previewSource } from '../src/facets.js'

test('facet assignment handles old notebooks, replacement, moving, swapping and clearing', () => {
  const empty = facetsOf({})
  assert.deepEqual(empty, { row: -1, col: -1 })
  const first = placeFacet(empty, 'col', 0)
  assert.deepEqual(first, { row: -1, col: 0 })
  assert.deepEqual(placeFacet(first, 'row', 0), { row: 0, col: -1 })
  const both = Object.freeze(placeFacet(first, 'row', 1))
  assert.deepEqual(facetsOf({ facets: both }), { row: 1, col: 0 })
  assert.deepEqual(placeFacet(both, 'col', 2), { row: 1, col: 2 })
  assert.deepEqual(placeFacet(both, 'col', 0), both)
  assert.deepEqual(placeFacet(both, 'row', 0), { row: 0, col: 1 })
  assert.deepEqual(placeFacet(both, 'col', 1), { row: 0, col: 1 })
  assert.deepEqual(placeFacet(both, 'row', -1), first)
  assert.deepEqual(placeFacet(first, 'col', -1), empty)
})

test('only plotted rows set levels and cell positions after filtering and missing-value removal', () => {
  const data = parseCSV(
    'Site,Year,Value,Keep\nA,1999,2,no\nZ,2024,52,yes\nC,2023,,yes\nB,2020,6,yes\nZ,2024,9,yes\nB,2024,14,yes',
  )
  const kept = filterIndices(data, [{ index: 3, op: 'eq', value: 'yes' }])
  const { points } = analyze(data, plotFor(data, { x: 2, y: -1 }), kept)
  const grid = partition(data, points, { row: 0, col: 1 })
  assert.deepEqual(grid.rows, ['Z', 'B'])
  assert.deepEqual(grid.cols, ['2020', '2024'])
  assert.deepEqual(
    grid.cells,
    new Map([
      [1, [0, 2]],
      [2, [1]],
      [3, [3]],
    ]),
  )
  const swapped = partition(data, points, { row: 1, col: 0 })
  assert.deepEqual(swapped.rows, grid.cols)
  assert.deepEqual(swapped.cols, grid.rows)
  assert.deepEqual(
    swapped.cells,
    new Map([
      [2, [0, 2]],
      [1, [1]],
      [3, [3]],
    ]),
  )
})

test('missing cells, literal labels, numeric zero and closely spaced values remain distinct', () => {
  const data = parseCSV('Name,Value\nMissing,0\n,2.000001\nMissing (2),2.000002\nZ,\n,-4\n,2.000001')
  const grid = partition(
    data,
    data.rows.map((_, i) => ({ i })),
    { row: 0, col: 1 },
  )
  assert.deepEqual(grid.rows, ['Missing', 'Missing (3)', 'Missing (2)', 'Z'])
  assert.deepEqual(grid.cols, ['-4', '0', '2.000001', '2.000002', 'Missing'])
  assert.deepEqual(grid.cells.get(7), [1, 5])
  assert.deepEqual(grid.cells.get(19), [3])
  assert.deepEqual(grid.cells.get(1), [0])
})

test('a single facet uses point order and retains multiple measurements from one source row', () => {
  const data = parseCSV('Name\nA\nB\nC')
  const points = [{ i: 2 }, { i: 0 }, { i: 2 }, { i: 0 }]
  const cells = new Map([
    [0, [0, 2]],
    [1, [1, 3]],
  ])
  assert.deepEqual(partition(data, points, { row: 0, col: -1 }), {
    rows: ['C', 'A'],
    cols: [''],
    cells,
  })
  assert.deepEqual(partition(data, points, { row: -1, col: 0 }), {
    rows: [''],
    cols: ['C', 'A'],
    cells,
  })
  assert.deepEqual(partition(data, points, facetsOf({})), {
    rows: [''],
    cols: [''],
    cells: new Map([[0, [0, 1, 2, 3]]]),
  })
  assert.deepEqual(partition(data, [], { row: 0, col: -1 }), {
    rows: [''],
    cols: [''],
    cells: new Map(),
  })
})

test('a large sparse grid allocates only occupied cells without capping or binning', () => {
  const rows = Array.from({ length: 1000 }, (_, i) => [i, 'ID ' + i])
  const data = { columns: [{ type: 'number' }, { type: 'category' }], rows }
  const graph = partition(
    data,
    rows.map((_, i) => ({ i })),
    { row: 0, col: 1 },
  )
  assert.equal(graph.rows.length, 1000)
  assert.equal(graph.cols.length, 1000)
  assert.equal(graph.cells.size, 1000)
  assert.deepEqual(graph.cells.get(999999), [999])
  assert.equal(graph.cells.has(999998), false)
})

test('hovering an edge reflows only the current plots and leaves the remaining slots gray', () => {
  const empty = facetsOf({})
  const across = placeFacet(empty, 'col', 0)
  const down = placeFacet(empty, 'row', 1)
  const both = placeFacet(across, 'row', 1)
  assert.deepEqual(previewSource(empty, across, 0, 0, 1, 1), [0, 0])
  assert.equal(previewSource(empty, across, 0, 1, 1, 1), null)
  assert.deepEqual(previewSource(across, both, 0, 2, 1, 3), [0, 2])
  assert.equal(previewSource(across, both, 1, 2, 1, 3), null)
  assert.deepEqual(previewSource(down, both, 1, 0, 2, 1), [1, 0])
  assert.equal(previewSource(down, both, 1, 1, 2, 1), null)
  assert.deepEqual(previewSource(both, placeFacet(both, 'row', 0), 2, 1, 2, 3), [1, 2])
})

test('large facet dimensions page without dropping any levels and clamp when filters change', () => {
  assert.deepEqual(facetPage(103, 4, 25), { index: 25, start: 100, length: 3, total: 103 })
  assert.deepEqual(facetPage(3, 4, 25), { index: 0, start: 0, length: 3, total: 3 })
})
