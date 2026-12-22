import { coerceValue } from './data.js'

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
