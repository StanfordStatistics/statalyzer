import React, { useMemo, useState } from 'react'
import { LuChevronLeft, LuChevronRight, LuDownload } from 'react-icons/lu'
import { fmt, prob } from './analysis.js'
import { analysisTable, resultCSV } from './analysisTables.js'
import { download, IconButton } from './ui.jsx'
import './analysis-table.css'

const pageSize = 100
const percentages = new Set([
  'proportion',
  'percentX',
  'percentY',
  'percentTotal',
  'proportionDifference',
])
const shortHeaders = { sd: 'SD', min: 'Min', q1: 'Q1', q3: 'Q3', max: 'Max' }

// Screen formatting and paging never change the values or rows in the CSV.
export function ResultTable({
  table,
  active,
  onActivate,
  estimateAction,
  selectedEntry,
  selectEntry,
  caption,
  toolbarEnd,
  groupCount,
}) {
  const { title, headers, rows, keys, entryIndices } = table
  const [page, go] = useState(0)
  if (!rows.length) return null
  const start = Math.min(page, Math.floor((rows.length - 1) / pageSize)) * pageSize
  const end = Math.min(start + pageSize, rows.length)
  const compact = keys?.includes('q1') && keys.includes('q3')
  const headings = compact
    ? headers.map((name, i) => shortHeaders[keys[i]] ?? name)
    : (table.displayHeaders ?? headers)
  function save() {
    download(resultCSV(table), 'text/csv;charset=utf-8', 'analysis.csv')
  }
  function isActive(i) {
    return onActivate && keys?.[i] && keys[i] === active
  }
  function canActivate(i) {
    return onActivate && keys?.[i] && !keys[i].endsWith('Difference')
  }
  return (
    <div className="analysis-table">
      <div className="table-toolbar">
        <span>{caption ?? title}</span>
        {rows.length > pageSize && (
          <span className="row tight">
            <IconButton
              label="Previous results"
              disabled={!start}
              onClick={() => go(start / pageSize - 1)}
            >
              <LuChevronLeft />
            </IconButton>
            {fmt(start + 1)}–{fmt(end)} of {fmt(rows.length)}
            <IconButton
              label="Next results"
              disabled={end === rows.length}
              onClick={() => go(start / pageSize + 1)}
            >
              <LuChevronRight />
            </IconButton>
          </span>
        )}
        <button className="link" onClick={save}>
          <LuDownload /> Download CSV
        </button>
        {toolbarEnd}
      </div>
      <div
        className={
          'table-window' + (groupCount || compact ? ' grouped' : '') + (compact ? ' five-number' : '')
        }
      >
        <table aria-label={title}>
          <thead>
            <tr>
              {headers.map((name, i) => {
                const action = estimateAction?.(i)
                return (
                  <th
                    scope="col"
                    key={i}
                    title={name}
                    className={isActive(i) ? 'current' : ''}
                    data-term={
                      table.comparison && i >= table.groupColumns && i < table.groupColumns + 2
                        ? i - table.groupColumns + 1
                        : undefined
                    }
                  >
                    {action || canActivate(i) ? (
                      <button
                        className={
                          keys[i] === 'difference' || keys[i].endsWith('Difference')
                            ? 'difference-heading'
                            : undefined
                        }
                        aria-label={name}
                        title={action?.title}
                        aria-pressed={action ? action.selected : isActive(i)}
                        onClick={action?.run ?? (() => onActivate(keys[i]))}
                      >
                        {headings[i]}
                      </button>
                    ) : (
                      headings[i]
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.slice(start, end).map((row, offset) => {
              const entry = entryIndices?.[start + offset]
              const selected = selectEntry && entry === selectedEntry
              return (
                <tr
                  key={start + offset}
                  className={selected ? 'chosen' : ''}
                  onClick={selectEntry ? () => selectEntry(entry) : undefined}
                >
                  {row.map((value, i) => {
                    const action = estimateAction?.(i, row)
                    const status = i === headers.length - 1 && /^Status( \(\d+\))?$/.test(headers[i])
                    const label =
                      typeof value === 'number' && !keys?.[i] && /^p-value/i.test(headers[i])
                        ? prob(value)
                        : fmt(value, table.comparison || percentages.has(keys?.[i]) ? 2 : 4)
                    return (
                      <td
                        key={i}
                        title={typeof value === 'string' ? value : undefined}
                        onClick={
                          action?.check ??
                          action?.run ??
                          (canActivate(i) ? () => onActivate(keys[i]) : undefined)
                        }
                        data-position={action?.order || undefined}
                        className={
                          action?.selected
                            ? 'chosen-estimate'
                            : status
                              ? 'status'
                              : isActive(i)
                                ? 'current'
                                : canActivate(i)
                                  ? 'selectable'
                                  : ''
                        }
                      >
                        {action?.check && (
                          <button
                            className="cell-check"
                            role="checkbox"
                            aria-checked={!!action.order}
                            aria-label={'Compare ' + label + '% · ' + action.cellName}
                            aria-description={
                              action.order === 1
                                ? 'First percentage'
                                : action.order === 2
                                  ? 'Second percentage'
                                  : undefined
                            }
                            data-order={action.order || undefined}
                            title={
                              action.order
                                ? 'Remove selection ' + action.order
                                : action.replace
                                  ? 'Replace the second percentage'
                                  : 'Select for comparison'
                            }
                          />
                        )}
                        {action ? (
                          <button
                            className="estimate-link"
                            title={action.title}
                            aria-label={label + ' · ' + action.title}
                            aria-pressed={action.selected}
                            onClick={
                              action.check
                                ? (e) => {
                                    e.stopPropagation()
                                    if (e.shiftKey) action.check()
                                    else action.run()
                                  }
                                : undefined
                            }
                          >
                            {label}
                          </button>
                        ) : selectEntry && !i ? (
                          <button
                            aria-pressed={!!selected}
                            aria-label={'Details for row ' + (start + offset + 1)}
                          >
                            {label}
                          </button>
                        ) : (
                          label
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function AnalysisTable({ a, indices, full = false, ...props }) {
  const table = useMemo(() => analysisTable(a, indices, { full }), [a, indices, full])
  const groupCount = a.strata?.entries.length
  let caption = a.xName ? a.yName + ' by ' + a.xName : a.yName
  if (groupCount) {
    caption = fmt(groupCount) + (groupCount === 1 ? ' group' : ' groups')
    if (props.selectEntry) caption += ' · Select a row for details'
  } else if (full || a.group) caption = table.title
  return <ResultTable key={table.headers.join('\n')} {...{ table, caption, groupCount }} {...props} />
}
