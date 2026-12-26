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
function individualSelection(a) {
  const columns = Object.values(axesOf(a.c)).filter((i) => i >= 0)
  const types = new Set(columns.map((i) => a.data.columns[i]?.type))
  const sections = []
  if (types.has('number')) sections.push(['Quantitative', quantitativeOptions])
  if (types.has('category')) sections.push(['Categorical', categoricalOptions])
  const labels = measureLabels(sections)
  // Single-axis selections can also be stored in c.statistics.
  const saved = a.c.individual ?? (a.method === 'explore' && a.r ? selection(a) : null)
  const keys = (saved?.keys ?? []).filter((key) => labels.has(key))
  const active = keys.includes(saved?.active) ? saved.active : keys.at(-1)
  return { columns, keys, sections, labels, active }
}

export function summarySelection(a) {
  const individual = individualSelection(a)
  const pair = individual.columns.length === 2 && a.r && a.method !== 'explore' ? selection(a) : null
  const picked = individual.keys.length + (pair?.keys.length ?? 0)
  return { individual, pair, picked }
}

export function sampleTables(a, indices, full = false, proportions = a.c.proportions) {
  const { individual, pair } = summarySelection(a)
  if (!individual.columns.length) return []
  const tables = []
  // Use the same clickable means for a column comparison and an individual
  // summary. A previously configured design can still supply a saved result.
  const compareMeans =
    !full && a.method === 'scatter' && !a.c.design && pair?.keys.includes('difference')
  if (pair) {
    const keys = full
      ? [...pair.labels.keys()]
      : compareMeans
        ? pair.keys.filter((k) => k !== 'difference')
        : pair.keys
    if (full ? a.method !== 'counts' : keys.some((key) => !twoWayPercentages.has(key))) {
      const source = compareMeans ? { ...a, c: { ...a.c, statistics: keys } } : a
      const table = analysisTable(source, indices, { full })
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
  if (compareMeans || individual.keys.length || (full && !pair)) {
    const keys = full ? [...individual.labels.keys()] : individual.keys
    const measures = compareMeans && !keys.includes('mean') ? ['mean', ...keys] : keys
    for (const table of individualTables(a, indices, individual.columns, measures))
      tables.push({
        ...table,
        individual: true,
        ...(compareMeans && { title: 'Column means · Available values' }),
      })
  }
  return tables
}
