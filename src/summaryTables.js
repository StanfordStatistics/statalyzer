import { axesOf } from './axes.js'
import { analysisTable } from './analysisTables.js'
import { individualTables } from './individualTables.js'
import { relationshipTables } from './relationshipTables.js'
import { differenceTable } from './proportions.js'
import {
  categoricalOptions,
  measureLabels,
  quantitativeOptions,
  selection,
  twoWayPercentages,
} from './statistics.js'

// The axis pair and the individual columns are separate questions. Changing
// one checklist does not replace the answers from the other.
export function individualSelection(a, choice = a.c.individual) {
  const axes = Object.values(axesOf(a.c)).filter((i) => i >= 0)
  const scope =
    axes.length === 1 && axes[0] === choice?.scope
      ? 'axes'
      : (choice?.scope ?? (axes.length ? 'axes' : 'all'))
  const columns = scope === 'all' ? a.data.columns.map((_, i) => i) : scope === 'axes' ? axes : [scope]
  const types = new Set(columns.map((i) => a.data.columns[i]?.type))
  const sections = []
  if (types.has('number')) sections.push(['Quantitative', quantitativeOptions])
  if (types.has('category')) sections.push(['Categorical', categoricalOptions])
  const labels = measureLabels(sections)
  // Single-axis selections can also be stored in c.statistics.
  const saved = choice ?? (a.method === 'explore' && a.r ? selection(a) : null)
  const keys = (saved?.keys ?? []).filter((key) => labels.has(key))
  const active = keys.includes(saved?.active) ? saved.active : keys.at(-1)
  return { scope, columns, keys, sections, labels, active }
}

export function summarySelection(a) {
  const individual = individualSelection(a)
  const pair = a.c.x >= 0 && a.r && a.method !== 'explore' ? selection(a) : null
  const picked = individual.keys.length + (pair?.keys.length ?? 0)
  return { individual, pair, picked }
}

export function sampleTables(a, indices, full = false, proportions = a.c.proportions) {
  const { individual, pair } = summarySelection(a)
  const tables = []
  if (pair) {
    const keys = full ? [...pair.labels.keys()] : pair.keys
    if (full ? a.method !== 'counts' : keys.some((key) => !twoWayPercentages.has(key))) {
      const table = analysisTable(a, indices, { full })
      const independent = !full && keys.includes('difference') && a.c.design === 'independent'
      const title =
        a.method === 'scatter'
          ? (independent ? '' : 'Complete pairs · ') + a.yName + ' vs. ' + a.xName
          : a.yName + ' by ' + a.xName
      tables.push({ ...table, title })
    }
    if (full && a.method === 'scatter') {
      const c = {
        ...a.c,
        statistics: ['correlation', 'rSquared', 'slope', 'intercept'],
        line: false,
      }
      tables.push({
        ...analysisTable({ ...a, c }, indices),
        title: 'Relationship · ' + a.yName + ' vs. ' + a.xName,
      })
    }
    for (const table of relationshipTables(a, indices, keys)) {
      tables.push(table)
      if (proportions?.length === 2 && table.keys.includes(proportions[0].key)) {
        tables.push(differenceTable(a, proportions))
      }
    }
  }
  if (individual.keys.length || (full && !pair)) {
    const keys = full ? [...individual.labels.keys()] : individual.keys
    for (const table of individualTables(a, indices, individual.columns, keys))
      tables.push({ ...table, individual: true })
  }
  return tables
}
