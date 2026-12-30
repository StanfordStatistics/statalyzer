import { coerceValue } from './data.js'
import { regressionDiagnostics, short } from './analysis.js'
import { evaluateFormula } from './formula.js'

export function validColumnName(columns, index, draft) {
  const name = draft.trim()
  if (!name) throw new Error('Enter a column name.')
  if (columns.some((col, i) => i !== index && col.name === name))
    throw new Error('Another column already has that name.')
  return name
}

export function renameColumn(data, index, draft) {
  const name = validColumnName(data.columns, index, draft)
  if (name === data.columns[index].name) return data
  const columns = data.columns.slice()
  columns[index] = { ...columns[index], name }
  return { ...data, columns }
}

// Convert every observation, including those outside the current filter, grid
// search or page. Validate them all before copying any of the table's rows.
export function toggleColumnType(data, index) {
  const column = data.columns[index]
  const type = column.type === 'category' ? 'number' : 'category'
  const values = data.rows.map((row, i) => {
    const value = row[index]
    try {
      return coerceValue(value, type)
    } catch {
      const text = String(value)
      const preview = text.length > 28 ? text.slice(0, 27) + '…' : text
      throw new Error(
        '“' +
          column.name +
          '” cannot be quantitative. Row ' +
          (i + 1) +
          ' contains “' +
          preview +
          '”. Enter a number or leave the cell blank.',
      )
    }
  })
  const columns = data.columns.slice()
  columns[index] = { ...column, type }
  const rows = data.rows.map((row, i) => {
    if (row[index] === values[i]) return row
    const next = row.slice()
    next[index] = values[i]
    return next
  })
  return { ...data, columns, rows }
}

export function uniqueColumnName(columns, base) {
  const taken = new Set(columns.map((col) => col.name))
  let name = base
  for (let i = 2; taken.has(name); i++) name = base + ' (' + i + ')'
  return name
}

// Saved columns hold fixed values. They do not follow later edits to their sources.
export function appendColumn(data, name, values) {
  return {
    ...data,
    columns: [...data.columns, { name, type: 'number' }],
    rows: data.rows.map((row, i) => [...row, values[i] ?? null]),
  }
}

// Residuals and fitted values follow a.points, which records each source row.
// Rows outside the plot's filters, with missing values or in failed groups stay blank.
export function regressionColumns(data, a, which) {
  const d = regressionDiagnostics(a)
  const values = new Array(data.rows.length).fill(null)
  d.points.forEach((p, k) => {
    const v = d.r?.[which]?.[k]
    if (Number.isFinite(v)) values[p.i] = v
  })
  const label = (i) => short(data.columns[i]?.name)
  const { c } = a
  let base =
    (which === 'fitted' ? 'Fitted: ' : 'Residual: ') +
    label(c.y) +
    ' ~ ' +
    [c.x, ...(c.extras ?? [])].map(label).join(' + ')
  if (a.strata) base += ', by ' + a.strata.columns.map(label).join(' and ')
  return appendColumn(data, uniqueColumnName(data.columns, base), values)
}

// Returns the new dataset and the number of rows whose inputs were present
// but whose result was undefined, such as the log of a nonpositive value.
// Given `indices`, the formula uses and fills only those rows.
export function formulaColumn(data, text, draftName, indices) {
  const name = validColumnName(data.columns, data.columns.length, draftName)
  const { values, missing, invalid } = evaluateFormula(data, text, indices)
  if (missing + invalid === (indices ?? data.rows).length)
    throw new Error('The formula is blank or undefined in every row.')
  return { data: appendColumn(data, name, values), missing, invalid }
}
