import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { plotFor, studyFor } from '../src/axes.js'
import { renameColumn, toggleColumnType } from '../src/column.js'
import { parseCSV } from '../src/data.js'
import { intervalTable } from '../src/intervals.js'
import { sampleTables } from '../src/summaryTables.js'
import {
  currentAnalysis,
  currentDataset,
  initialWorkspace,
  plotNames,
  workspaceReducer,
} from '../src/workspaceState.js'

const scores = parseCSV('Section,Hours,Score,Site\nA,1,10,S\nA,2,20,T\nB,3,30,S\nB,4,40,T', 'Scores')
const sectionA = { index: 0, op: 'eq', value: 'A' }
const means = {
  individual: { keys: ['mean', 'sd'] },
  interval: { key: 'mean', individual: true, variable: 2 },
  confidence: 0.9,
}
const apply = (history, type, params) => workspaceReducer(history, { type, ...params })
const dataset = (history) => currentDataset(history.now)
const active = (history) => currentAnalysis(dataset(history))
const plot = (h, x, y, diff) =>
  apply(h, 'replace', { c: { ...plotFor(dataset(h).data, { x, y }), ...diff } })
function analyze(h) {
  const { data } = dataset(h)
  const { c, filters } = active(h)
  return analyzeWorkspace(data, c, filterIndices(data, filters))
}

test('a new session starts empty until a dataset is chosen', () => {
  const empty = initialWorkspace()
  assert.deepEqual(empty.now.datasets, [])
  assert.equal(dataset(empty), undefined)
  assert.equal(empty.past.length, 0)
  const loaded = apply(empty, 'import', { data: scores })
  assert.equal(dataset(loaded).plots.length, 1)
  assert.deepEqual(active(loaded).c.axes, { x: -1, y: -1 })
  assert.deepEqual(apply(loaded, 'undo').now, empty.now)
  assert.deepEqual(apply(apply(loaded, 'undo'), 'redo').now, loaded.now)
})

test('import adds a dataset and each dataset remembers its own active plot', () => {
  let h = plot(initialWorkspace(scores), 2, -1, means)
  const source = dataset(h).id
  const first = active(h)
  h = apply(h, 'newPlot')
  assert.deepEqual(active(h).c.axes, { x: -1, y: -1 })
  assert.equal(active(h).c.individual, undefined)
  h = plot(h, 1, 2, { statistics: ['correlation'] })
  const second = active(h)
  h = apply(h, 'import', { data: scores })
  const other = dataset(h).id
  assert.deepEqual(
    h.now.datasets.map((d) => d.data.name),
    ['Scores', 'Scores (2)'],
  )
  assert.equal(dataset(h).plots.length, 1)
  assert.deepEqual(plotNames(dataset(h)), ['Plot 1'])
  h = plot(h, 0, -1)
  h = apply(h, 'selectDataset', { id: source })
  assert.deepEqual(active(h), second)
  h = apply(h, 'selectPlot', { id: first.id })
  assert.deepEqual(active(h), first)
  h = apply(h, 'selectDataset', { id: other })
  assert.deepEqual(active(h).c.axes, { x: 0, y: -1 })
  h = apply(h, 'selectDataset', { id: source })
  assert.deepEqual(active(h), first)
})

test('a duplicate starts with the same filters, facets and interval, then changes independently', () => {
  let h = plot(initialWorkspace(scores), 2, -1, { ...means, facets: { row: 3, col: -1 }, color: 0 })
  h = apply(h, 'filter', { filters: [sectionA] })
  const first = active(h)
  h = apply(h, 'duplicatePlot')
  assert.deepEqual(active(h).c, first.c)
  assert.deepEqual(active(h).filters, first.filters)
  assert.deepEqual(plotNames(dataset(h)), ['Score', 'Score (2)'])
  h = apply(h, 'filter', { filters: [] })
  h = apply(h, 'update', {
    diff: { interval: null, confidence: 0.99, facets: { row: -1, col: 0 }, color: -1 },
  })
  assert.deepEqual(dataset(h).plots[0], first)
  assert.equal(active(h).c.interval, null)
  assert.deepEqual(analyze(h).strata.columns, [0])
  h = apply(h, 'selectPlot', { id: first.id })
  assert.deepEqual(analyze(h).indices, [0, 1])
  assert.deepEqual(analyze(h).strata.columns, [3, 0])
  h = apply(h, 'newPlot')
  assert.deepEqual(active(h).filters, [])
  assert.equal(active(h).c.interval, undefined)
  assert.equal(active(h).c.color, -1)
})

test('the Statistics controls remember the relationship or individual view per plot without an extra undo step', () => {
  let h = plot(initialWorkspace(scores), 1, 2, means)
  const first = active(h).id
  const past = h.past
  h = apply(h, 'selectSummary', { individualFirst: true })
  assert.equal(h.past, past)
  h = apply(h, 'duplicatePlot')
  h = apply(h, 'selectSummary', { individualFirst: false })
  assert.equal(active(h).c.individualFirst, false)
  h = apply(h, 'selectPlot', { id: first })
  assert.equal(active(h).c.individualFirst, true)
  assert.deepEqual(active(h).c.individual.keys, ['mean', 'sd'])
  assert.deepEqual(active(h).c.axes, { x: 1, y: 2 })
})

test('edits recalculate every plot on the same table and leave other imports alone', () => {
  let h = apply(initialWorkspace(scores), 'import', { data: scores })
  h = plot(h, 2, -1, means)
  const summary = active(h).id
  h = plot(apply(h, 'newPlot'), 1, 2, { statistics: ['correlation'] })
  const correlation = () => {
    const a = analyze(h)
    return sampleTables(a, a.indices)[0].rows[0][0]
  }
  assert.ok(Math.abs(correlation() - 1) < 1e-10)
  const data = structuredClone(dataset(h).data)
  data.rows[0][2] = 50
  h = apply(h, 'edit', { data })
  assert.ok(correlation() < 0)
  h = apply(h, 'selectPlot', { id: summary })
  const a = analyze(h)
  assert.equal(sampleTables(a, a.indices)[0].rows[0][1], 35)
  assert.equal(intervalTable(a, a.c.interval, a.c.confidence).rows[0][0], 35)
  assert.equal(h.now.datasets[0].data.rows[0][2], 10)
  h = apply(h, 'undo')
  assert.equal(dataset(h).data.rows[0][2], 10)
})

test('labels follow column names until a tab gets a custom name', () => {
  let h = plot(initialWorkspace(scores), 0, 2)
  h = apply(h, 'duplicatePlot')
  h = apply(h, 'renamePlot', { name: '  Comparison  ' })
  h = apply(h, 'edit', { data: renameColumn(scores, 2, 'Points') })
  assert.deepEqual(plotNames(dataset(h)), ['Points by Section', 'Comparison'])
  h = apply(h, 'renamePlot', { name: '' })
  assert.deepEqual(plotNames(dataset(h)), ['Points by Section', 'Points by Section (2)'])
  h = apply(h, 'newPlot')
  assert.equal(plotNames(dataset(h)).at(-1), 'Plot 3')
  h = apply(h, 'renameDataset', { name: '  Final  ' })
  assert.equal(dataset(h).data.name, 'Final')
  assert.equal(dataset(h).plots.length, 3)
})

test('deleting a column updates every affected axis, mapping, filter and interval', () => {
  let h = plot(initialWorkspace(scores), 0, 2, { statistics: ['mean', 'sd'] })
  h = apply(h, 'filter', { filters: [sectionA] })
  const exploration = {
    ...plotFor(scores, { x: 1, y: 2 }),
    ...means,
    color: 0,
    shape: 3,
    size: 2,
    facets: { row: 0, col: 3 },
  }
  const fit = { ...studyFor(scores, exploration, 'regression'), exploration }
  h = apply(apply(h, 'newPlot'), 'replace', { c: fit })
  h = apply(h, 'filter', { filters: [sectionA, { index: 3, op: 'eq', value: 'T' }] })
  h = apply(h, 'newPlot')
  const omit = (row) => row.slice(1)
  const data = { ...scores, columns: omit(scores.columns), rows: scores.rows.map(omit) }
  const before = h.now
  h = apply(h, 'edit', { data, removed: 0 })
  const [first, second] = dataset(h).plots
  assert.deepEqual(first.c.axes, { x: -1, y: 1 })
  assert.equal(first.c.method, 'explore')
  assert.equal(first.c.statistics, undefined)
  assert.deepEqual(first.filters, [])
  for (const c of [second.c, second.c.exploration]) {
    assert.deepEqual(c.axes, { x: 0, y: 1 })
    assert.deepEqual(c.facets, { row: -1, col: 2 })
    assert.deepEqual([c.color, c.shape, c.size], [-1, 2, 1])
  }
  assert.deepEqual(second.c.exploration.individual, means.individual)
  assert.equal(second.c.exploration.interval.variable, 1)
  assert.deepEqual(second.filters, [{ index: 2, op: 'eq', value: 'T' }])
  assert.deepEqual(apply(h, 'undo').now, before)
})

test('changing a type updates hidden plots and clears only incompatible settings', () => {
  let h = plot(initialWorkspace(scores), 1, 2, { statistics: ['correlation'] })
  h = apply(h, 'filter', { filters: [sectionA, { index: 2, op: 'gt', value: '20' }] })
  h = plot(apply(h, 'newPlot'), 1, -1, {
    ...means,
    interval: { ...means.interval, variable: 1 },
    plot: 'Dot plot',
    size: 2,
  })
  h = plot(apply(h, 'newPlot'), 0, -1, { statistics: ['proportion'] })
  const third = active(h)
  h = apply(h, 'edit', { data: toggleColumnType(scores, 2) })
  const [first, second] = dataset(h).plots
  assert.equal(first.c.method, 'grouped')
  assert.equal(first.c.statistics, undefined)
  assert.deepEqual(first.filters, [sectionA])
  assert.equal(second.c.size, -1)
  assert.equal(second.c.interval.variable, 1)
  assert.deepEqual(second.c.individual, means.individual)
  assert.deepEqual(active(h), third)
})

test('undo and redo follow edits across navigation, including closing a dataset with several plots', () => {
  let h = apply(initialWorkspace(scores), 'import', { data: scores })
  h = plot(apply(h, 'newPlot'), 0, 2)
  const target = dataset(h)
  h = apply(h, 'renamePlot', { name: 'By section' })
  const past = h.past
  h = apply(h, 'selectDataset', { id: h.now.datasets[0].id })
  assert.equal(h.past, past)
  h = apply(h, 'undo')
  assert.deepEqual(dataset(h), target)
  h = apply(h, 'selectPlot', { id: target.plots[0].id })
  h = apply(h, 'redo')
  assert.equal(active(h).name, 'By section')
  const before = h.now
  h = apply(h, 'closeDataset')
  assert.equal(h.now.datasets.length, 1)
  h = apply(h, 'undo')
  assert.deepEqual(h.now, before)
  h = apply(h, 'renameDataset', { name: 'Renamed' })
  assert.equal(h.future.length, 0)
})

test('closing the final plot leaves a blank plot and an empty workspace can reopen data', () => {
  let h = plot(initialWorkspace(scores), 1, 2)
  const original = active(h)
  h = apply(h, 'newPlot')
  h = apply(h, 'closePlot')
  assert.deepEqual(active(h), original)
  h = apply(h, 'closePlot')
  assert.deepEqual(plotNames(dataset(h)), ['Plot 1'])
  assert.deepEqual(active(h).c.axes, { x: -1, y: -1 })
  h = apply(h, 'undo')
  assert.deepEqual(active(h), original)
  h = apply(h, 'closeDataset')
  assert.equal(dataset(h), undefined)
  assert.deepEqual(active(apply(h, 'undo')), original)
  h = apply(h, 'import', { data: scores })
  assert.equal(dataset(h).data.name, 'Scores')
  assert.equal(dataset(h).plots.length, 1)
})

test('slider edits share one undo step and history has a bounded size', () => {
  let h = initialWorkspace(scores)
  const gesture = {}
  for (const bins of [12, 13, 14]) h = apply(h, 'update', { diff: { bins }, gesture })
  assert.equal(h.past.length, 1)
  assert.equal(active(apply(h, 'undo')).c.bins, 0)
  for (let bins = 1; bins <= 60; bins++) h = apply(h, 'update', { diff: { bins } })
  assert.equal(h.past.length, 50)
})
