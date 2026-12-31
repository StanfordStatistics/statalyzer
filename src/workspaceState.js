import { groupingColumns, short } from './analysis.js'
import { regroupInterval } from './intervals.js'
import { axesOf, mapping, plotFor, retypePlot } from './axes.js'
import { facetsOf } from './facets.js'
import { moveRows, setRowOut } from './leftOut.js'

// Only the dataset owns rows. Plots hold column references and their own
// analysis settings. All updates are immutable, including edits to a cell.
function blankPlot(data, id, number) {
  return { id, number, name: '', c: plotFor(data, { x: -1, y: -1 }), filters: [], leftOut: [] }
}

export function currentDataset(workspace) {
  return workspace.datasets.find((d) => d.id === workspace.datasetId)
}

export function currentAnalysis(dataset) {
  return dataset?.plots.find((p) => p.id === dataset.plotId)
}

function uniqueName(name, taken) {
  let candidate = name
  for (let i = 2; taken.has(candidate); i++) candidate = name + ' (' + i + ')'
  return candidate
}

function autoName(data, { c, number }) {
  const { method, x, y } = mapping(data, axesOf(c))
  const label = (i) => short(data.columns[i]?.name)
  if (y < 0) return 'Plot ' + number
  if (method === 'explore') return label(y)
  if (method === 'grouped') return label(y) + ' by ' + label(x)
  if (c.method === 'regression') return 'Regression · ' + label(y)
  return label(y) + (method === 'scatter' ? ' vs. ' : ' and ') + label(x)
}

export function plotNames({ data, plots }) {
  // Explicit names stay stable when another tab changes its axes.
  const taken = new Set(plots.map((p) => p.name).filter(Boolean))
  return plots.map((plot) => {
    if (plot.name) return plot.name
    const name = uniqueName(autoName(data, plot), taken)
    taken.add(name)
    return name
  })
}

function addDataset(state, source) {
  const id = state.nextId
  const name = uniqueName(source.name, new Set(state.datasets.map((d) => d.data.name)))
  const data = { ...source, name }
  const plot = blankPlot(data, id + 1, 1)
  const dataset = { id, data, plots: [plot], plotId: plot.id }
  return { datasets: [...state.datasets, dataset], datasetId: id, nextId: id + 2 }
}

export function initialWorkspace(data) {
  const empty = { datasets: [], nextId: 1 }
  return {
    now: data ? addDataset(empty, data) : empty,
    past: [],
    future: [],
  }
}

// Column positions are shared by every plot, including an exploration behind
// a fitted model. Only losing an axis requires rebuilding that plot.
function removeColumn(data, c, index) {
  const shift = (i) => (i === index ? -1 : i > index ? i - 1 : i)
  const axes = axesOf(c)
  const facets = facetsOf(c)
  const next = {
    ...c,
    axes: { x: shift(axes.x), y: shift(axes.y) },
    x: shift(c.x),
    y: shift(c.y),
    color: shift(c.color),
    size: shift(c.size),
    shape: shift(c.shape),
    facets: { row: shift(facets.row), col: shift(facets.col) },
    extras: c.extras.filter((i) => i !== index).map(shift),
  }
  if (c.interval) {
    const shiftCell = (cell) =>
      cell.variable == null ? cell : { ...cell, variable: shift(cell.variable) }
    const { cells } = c.interval
    next.interval = cells
      ? { ...c.interval, cells: cells.map(shiftCell) }
      : c.interval.variable === index
        ? null
        : shiftCell(c.interval)
    if ([facets.row, facets.col, c.color, c.shape].includes(index)) {
      next.interval = regroupInterval(next.interval)
    }
  }
  if (axes.x === index || axes.y === index) return plotFor(data, next.axes, next)
  if (c.exploration) next.exploration = removeColumn(data, c.exploration, index)
  return next
}

function editDataset(before, data, removed) {
  const dataset = {
    ...before,
    plots: before.plots.map((plot) => {
      const leftOut = moveRows(plot.leftOut, before.data.rows, data.rows)
      return leftOut === plot.leftOut ? plot : { ...plot, leftOut }
    }),
  }
  const index = removed ?? dataset.data.columns.findIndex((col, i) => col.type !== data.columns[i].type)
  if (index < 0) return { ...dataset, data }
  const plots = dataset.plots.map((plot) => {
    const filters = plot.filters
      .filter((f) => f.index !== index)
      .map((f) => (removed != null && f.index > index ? { ...f, index: f.index - 1 } : f))
    let c
    if (removed != null) c = removeColumn(data, plot.c, index)
    else {
      c = retypePlot(data, plot.c, index)
      if (c.interval?.variable === index) c = { ...c, interval: null }
      if (c.interval && groupingColumns(dataset.data, plot.c).join() !== groupingColumns(data, c).join())
        c = { ...c, interval: regroupInterval(c.interval) }
    }
    return { ...plot, c, filters }
  })
  return { ...dataset, data, plots }
}

function replaceItem(list, item) {
  return list.map((entry) => (entry.id === item.id ? item : entry))
}

function editWorkspace(state, action) {
  const { datasets, nextId } = state
  const dataset = currentDataset(state)
  if (action.type === 'import') return addDataset(state, action.data)
  if (!dataset) return state
  const { data, plots } = dataset
  const plot = currentAnalysis(dataset)
  const updateDataset = (changes, next = nextId) => ({
    ...state,
    datasets: replaceItem(datasets, { ...dataset, ...changes }),
    nextId: next,
  })
  const updatePlot = (changes) => updateDataset({ plots: replaceItem(plots, { ...plot, ...changes }) })
  switch (action.type) {
    case 'selectDataset':
      return datasets.some((d) => d.id === action.id) ? { ...state, datasetId: action.id } : state
    case 'selectPlot':
      return plots.some((p) => p.id === action.id) ? updateDataset({ plotId: action.id }) : state
    case 'selectSummary':
      return updatePlot({ c: { ...plot.c, individualFirst: action.individualFirst } })
    case 'renameDataset': {
      const name = uniqueName(
        action.name.trim(),
        new Set(datasets.filter((d) => d !== dataset).map((d) => d.data.name)),
      )
      return name && name !== data.name ? updateDataset({ data: { ...data, name } }) : state
    }
    case 'closeDataset': {
      const keep = datasets.filter((d) => d !== dataset)
      const active = keep[datasets.indexOf(dataset)] ?? keep.at(-1)
      return { ...state, datasets: keep, datasetId: active?.id }
    }
    case 'newPlot':
    case 'duplicatePlot': {
      const number = plots.at(-1).number + 1
      const added =
        action.type === 'newPlot'
          ? blankPlot(data, nextId, number)
          : {
              ...plot,
              id: nextId,
              number,
              name: plot.name ? uniqueName(plot.name, new Set(plotNames(dataset))) : '',
            }
      return updateDataset({ plots: [...plots, added], plotId: added.id }, nextId + 1)
    }
    case 'renamePlot': {
      const name = uniqueName(
        action.name.trim(),
        new Set(plotNames(dataset).filter((_, i) => plots[i] !== plot)),
      )
      return name === plot.name ? state : updatePlot({ name })
    }
    case 'closePlot': {
      if (plots.length === 1) {
        const added = blankPlot(data, nextId, 1)
        return updateDataset({ plots: [added], plotId: added.id }, nextId + 1)
      }
      const keep = plots.filter((p) => p !== plot)
      return updateDataset({ plots: keep, plotId: (keep[plots.indexOf(plot)] ?? keep.at(-1)).id })
    }
    case 'edit':
      return updateDataset(editDataset(dataset, action.data, action.removed))
    case 'filter':
      return updatePlot({ filters: action.filters })
    // Switch one row off or on. A row that is back in stays on the list.
    case 'leaveOut':
      return updatePlot({ leftOut: setRowOut(plot.leftOut, action.row, action.out) })
    // Put a row back and take it off the list, or every row without a number.
    case 'forgetRows':
      return updatePlot({
        leftOut: action.row == null ? [] : plot.leftOut.filter((p) => p.row !== action.row),
      })
    case 'replace':
      return updatePlot({ c: action.c })
    case 'update': {
      const c = { ...plot.c, ...action.diff }
      if (c.interval && groupingColumns(data, plot.c).join() !== groupingColumns(data, c).join())
        c.interval = regroupInterval(c.interval)
      return updatePlot({ c })
    }
    default:
      return state
  }
}

// Navigation is free. Undo and redo focus the tab that received the edit,
// even if the user has visited other tabs since then.
export function workspaceReducer(history, action) {
  const { past, now, future } = history
  if (action.type === 'undo') {
    if (!past.length) return history
    const last = past.at(-1)
    return { now: last.before, past: past.slice(0, -1), future: [last, ...future] }
  }
  if (action.type === 'redo') {
    if (!future.length) return history
    const [next, ...rest] = future
    return { now: next.after, past: [...past, next], future: rest }
  }
  const after = editWorkspace(now, action)
  if (after === now) return history
  if (
    action.type === 'selectDataset' ||
    action.type === 'selectPlot' ||
    action.type === 'selectSummary'
  ) {
    return { ...history, now: after, gesture: null }
  }
  const merge = action.gesture && history.gesture === action.gesture
  const before = merge ? past.at(-1).before : now
  return {
    past: [...(merge ? past.slice(0, -1) : past.slice(-49)), { before, after }],
    now: after,
    future: [],
    gesture: action.gesture,
  }
}
