import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  LuArrowDown,
  LuArrowUp,
  LuArrowUpDown,
  LuCheck,
  LuChevronDown,
  LuChevronFirst,
  LuChevronLast,
  LuChevronLeft,
  LuChevronRight,
  LuClipboardPaste,
  LuColumns,
  LuGripVertical,
  LuDownload,
  LuFileSpreadsheet,
  LuFileUp,
  LuFilter,
  LuLink2,
  LuPlus,
  LuSearch,
  LuTrash2,
  LuX,
} from 'react-icons/lu'
import { coerceValue, importGoogleSheet, parseCSV, toCSV } from './data.js'
import {
  formulaColumn,
  renameColumn,
  toggleColumnType,
  validColumnName,
} from './column.js'
import { buckets, fmt, frequencies } from './analysis.js'
import { aliasFor, evaluateFormula } from './formula.js'
import { DatasetIcon, Menu, Modal, Type, IconButton, download, dragKey } from './ui.jsx'
import './data.css'

const pageSize = 100
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const count = (n) => n.toLocaleString()
const dimensions = (data) =>
  count(data.rows.length) +
  (data.rows.length === 1 ? ' row' : ' rows') +
  ' · ' +
  count(data.columns.length) +
  (data.columns.length === 1 ? ' variable' : ' variables')

const addModes = [
  ['empty', 'Empty'],
  ['formula', 'Formula'],
]

// Prefer a short alias when it is unambiguous and can be typed as a name.
function formulaReference(columns, index) {
  const alias = aliasFor(columns[index].name)
  const unique = columns.filter((col) => aliasFor(col.name) === alias).length === 1
  return unique && /^[\p{L}_]/u.test(alias) ? alias : '`' + columns[index].name + '`'
}

function FormulaPreview({ data, formula }) {
  const result = useMemo(() => {
    if (!formula.trim()) return null
    try {
      return evaluateFormula(data, formula)
    } catch (error) {
      return { error: error.message }
    }
  }, [data, formula])
  if (!result) return null
  if (result.error)
    return (
      <p className="ds-formula-preview ds-formula-error" role="status">
        {result.error}
      </p>
    )
  const { values, missing, invalid } = result
  const computed = values.length - missing - invalid
  const sample = values
    .filter((v) => v != null)
    .slice(0, 3)
    .map((v) => fmt(v, 4))
  return (
    <p className="ds-formula-preview" role="status">
      Computed for {count(computed)} {computed === 1 ? 'row' : 'rows'}
      {sample.length > 0 && ', starting ' + sample.join(', ') + (computed > 3 ? '…' : '')}.
      {missing > 0 && ' ' + count(missing) + ' left blank: missing inputs.'}
      {invalid > 0 &&
        ' ' + count(invalid) + ' left blank: undefined (e.g. log of a nonpositive value or division by zero).'}
    </p>
  )
}

function AddColumnDialog({ data, onSave, onClose }) {
  const numeric = data.columns.map((col, i) => (col.type === 'number' ? i : -1)).filter((i) => i >= 0)
  const categorical = data.columns.map((col, i) => (col.type === 'number' ? -1 : i)).filter((i) => i >= 0)
  const [mode, setMode] = useState('empty')
  const [formula, setFormula] = useState('')
  const [name, setName] = useState('')
  const [named, setNamed] = useState(false)
  const [type, setType] = useState('number')
  const [error, setError] = useState('')
  const formulaInput = useRef()
  const suggest = (op, text = formula) => {
    if (!named) setName(op === 'formula' ? text.trim() : '')
  }
  const editFormula = (text) => {
    setFormula(text)
    suggest('formula', text)
    setError('')
  }
  function insert(index) {
    const input = formulaInput.current
    // A categorical variable needs a quoted value. Leave the cursor inside the quotes.
    const text = data.columns[index].type !== 'number'
    const token = formulaReference(data.columns, index) + (text ? ' == ""' : '')
    const startAt = input?.selectionStart ?? formula.length
    const endAt = input?.selectionEnd ?? formula.length
    const cursor = startAt + token.length - (text ? 1 : 0)
    editFormula(formula.slice(0, startAt) + token + formula.slice(endAt))
    requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(cursor, cursor)
    })
  }
  function submit(e) {
    e.preventDefault()
    try {
      if (mode === 'formula') {
        const { data: next, invalid } = formulaColumn(data, formula, name)
        return onSave(
          next,
          true,
          invalid
            ? count(invalid) +
                (invalid === 1 ? ' row was' : ' rows were') +
                ' left blank because the formula is undefined there.'
            : '',
        )
      }
      const label = validColumnName(data.columns, data.columns.length, name)
      onSave({
        ...data,
        columns: [...data.columns, { name: label, type }],
        rows: data.rows.map((row) => [...row, null]),
      })
    } catch (error) {
      setError(error.message)
    }
  }
  return (
    <Modal className="ds-dialog" title="Add variable" onClose={onClose}>
      <form className="ds-form" onSubmit={submit}>
        <fieldset>
          <legend>Values</legend>
          <div className="ds-types">
            {addModes.map(([value, label]) => (
              <button
                type="button"
                key={value}
                className="btn"
                aria-pressed={value === mode}
                disabled={value !== 'empty' && !data.columns.length}
                onClick={() => {
                  setMode(value)
                  suggest(value)
                  setError('')
                  if (value === 'formula') requestAnimationFrame(() => formulaInput.current?.focus())
                }}
              >
                {label}
                {mode === value && <LuCheck />}
              </button>
            ))}
          </div>
        </fieldset>
        {mode === 'formula' && (
          <>
            <label>
              Formula
              <input
                ref={formulaInput}
                className="field ds-formula"
                value={formula}
                spellCheck={false}
                autoComplete="off"
                placeholder={
                  numeric.length > 1
                    ? '2 * ' +
                      formulaReference(data.columns, numeric[1]) +
                      ' - ' +
                      formulaReference(data.columns, numeric[0])
                    : numeric.length
                      ? 'log(' + formulaReference(data.columns, numeric[0]) + ')'
                      : formulaReference(data.columns, 0) + ' == "…"'
                }
                onChange={(e) => editFormula(e.target.value)}
              />
            </label>
            <label>
              Insert variable
              <select
                className="field"
                value=""
                onChange={(e) => e.target.value !== '' && insert(+e.target.value)}
              >
                <option value="" disabled>
                  Choose a variable
                </option>
                {[
                  ['Quantitative', numeric],
                  ['Categorical (compare with text)', categorical],
                ].map(
                  ([label, list]) =>
                    list.length > 0 && (
                      <optgroup key={label} label={label}>
                        {list.map((i) => (
                          <option key={i} value={i}>
                            {data.columns[i].name} → {formulaReference(data.columns, i)}
                          </option>
                        ))}
                      </optgroup>
                    ),
                )}
              </select>
            </label>
            <FormulaPreview data={data} formula={formula} />
            <details className="ds-formula-help">
              <summary>Operators and functions</summary>
              <p>
                <code>+ − * / ^</code> and parentheses. <code>log</code> (natural), <code>log10</code>,{' '}
                <code>exp</code>, <code>sqrt</code>, <code>abs</code> and <code>pi</code>.
              </p>
              <p>
                <code>&lt; &lt;= &gt; &gt;= == !=</code> give 1 when true and 0 when false. For
                example, <code>mean(body_mass_g &gt; 4000)</code> is a proportion and{' '}
                <code>(x &gt; 1) * (x &lt; 3)</code> requires both.
              </p>
              <p>
                Compare a categorical variable with text in quotes using <code>==</code> or{' '}
                <code>!=</code>, e.g. <code>species == "Adelie"</code> or{' '}
                <code>body_mass_g * (sex == "female")</code>. Text matches case exactly.
              </p>
              <p>
                <code>mean</code>, <code>sd</code>, <code>min</code>, <code>max</code>,{' '}
                <code>median</code> and <code>quantile(x, q)</code> summarize every row where their
                argument is defined, including rows hidden by filters. For example,{' '}
                <code>(x - mean(x)) / sd(x)</code> standardizes <code>x</code>.
              </p>
              <p>
                Refer to a variable by its lowercase name with underscores or by its full name in
                backticks. Rows with a missing input or an undefined result stay blank. The values are
                saved and do not update if the data change later.
              </p>
            </details>
          </>
        )}
        <label>
          Variable name
          <input
            className="field"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setNamed(true)
              setError('')
            }}
            placeholder="e.g. Height (cm)"
            onFocus={(e) => e.target.select()}
            autoFocus
          />
        </label>
        {mode === 'empty' && (
          <fieldset>
            <legend>Variable type</legend>
            <div className="ds-types">
              {['number', 'category'].map((value) => (
                <button
                  type="button"
                  key={value}
                  className="btn"
                  aria-pressed={value === type}
                  onClick={() => {
                    setType(value)
                    setError('')
                  }}
                >
                  <Type col={{ type: value }} />
                  {value === 'number' ? 'Quantitative' : 'Categorical'}
                  {type === value && <LuCheck />}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {error && (
          <div className="ds-error" role="alert">
            {error}
          </div>
        )}
        <footer>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            Add variable
          </button>
        </footer>
      </form>
    </Modal>
  )
}

function DeleteColumnDialog({ columns, onDelete, onClose }) {
  const [index, setIndex] = useState('')
  return (
    <Modal className="ds-dialog" title="Delete variable" onClose={onClose}>
      <form
        className="ds-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (index !== '') onDelete(Number(index))
        }}
      >
        <label>
          Variable
          <select className="field" required value={index} onChange={(e) => setIndex(e.target.value)}>
            <option value="" disabled>
              Choose a variable
            </option>
            {columns.map(({ name }, i) => (
              <option key={i} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p>
          This removes the column from the dataset, including hidden rows. Plots using it will update.
        </p>
        <footer>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn ds-danger" disabled={index === ''}>
            Delete variable
          </button>
        </footer>
      </form>
    </Modal>
  )
}

// Keep the draft in the editor until a click away, Tab or Enter commits it.
// This avoids re-running the analysis on incomplete numbers such as "-".
function CellEditor({ value, type, label, onDone, notify, initial }) {
  const finished = useRef(false)
  function finish(input, move) {
    if (finished.current) return
    finished.current = true
    let next = value
    try {
      next = coerceValue(input.value, type)
    } catch (error) {
      notify(error.message + ' The original value was kept.')
    }
    onDone(next, move)
  }
  return (
    <textarea
      className="ds-editor"
      aria-label={label}
      rows={1}
      defaultValue={initial ?? value ?? ''}
      autoFocus
      onFocus={(e) => {
        if (initial == null) e.target.select()
      }}
      onBlur={(e) => finish(e.target)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') {
          finished.current = true
          onDone(value, 'stay')
        } else if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault()
          finish(e.target, e.key === 'Enter' ? 'down' : e.shiftKey ? 'left' : 'right')
        }
      }}
    />
  )
}

// Keep a miniature distribution on each draggable header. Sorting and
// searching only change the worksheet. Filters change these counts too.
function HeaderChart({ data, indices, index }) {
  const type = data.columns[index].type
  const counts = useMemo(() => {
    const values = indices.map((i) => data.rows[i][index]).filter((v) => v != null)
    if (!values.length) return []
    if (type === 'number') return buckets(values, 12).map((b) => b.n)
    return frequencies(values)
      .slice(0, 8)
      .map((row) => row[1])
  }, [data, indices, index, type])
  const max = Math.max(...counts, 1)
  const width = 36 / Math.max(counts.length, 5)
  return (
    <svg className={'ds-mini ' + type} viewBox="0 0 36 18" aria-hidden="true">
      {counts.map((n, i) => {
        const height = n ? Math.max(2, (16 * n) / max) : 0
        return <rect key={i} x={i * width} y={17 - height} width={width - 1} height={height} rx=".8" />
      })}
    </svg>
  )
}

function ColumnHeader({
  data,
  index,
  indices,
  axes,
  facets,
  sort,
  sortBy,
  setDragging,
  onChange,
  report,
}) {
  const column = data.columns[index]
  const [renaming, rename] = useState(false)
  const dragged = useRef(false)
  const finished = useRef(false)
  const heading = useRef(null)
  const sorted = sort?.index === index
  const axis = axes.x === index ? 'X' : axes.y === index ? 'Y' : undefined
  const facet = facets.row === index ? 'Row' : facets.col === index ? 'Col' : undefined
  const next = column.type === 'number' ? 'categorical' : 'quantitative'
  const current = column.type === 'number' ? 'Quantitative' : 'Categorical'
  const toggleLabel = current + ' · Change ' + column.name + ' to ' + next
  const items = [
    {
      label: 'Sort ascending',
      icon: <LuArrowUp />,
      selected: sorted && sort.direction === 1,
      onClick: () => sortBy(index, 1),
    },
    {
      label: 'Sort descending',
      icon: <LuArrowDown />,
      selected: sorted && sort.direction === -1,
      onClick: () => sortBy(index, -1),
    },
    ...(sorted
      ? [{ label: 'Clear sort', icon: <LuArrowUpDown />, onClick: () => sortBy(index, null) }]
      : []),
  ]
  function toggleType() {
    let nextData
    try {
      nextData = toggleColumnType(data, index)
    } catch (error) {
      report(error.message)
      return
    }
    report(null)
    onChange(nextData)
  }
  function finish(input, action) {
    if (finished.current) return
    let nextData = data
    if (action !== 'cancel') {
      try {
        nextData = renameColumn(data, index, input.value)
        report(null)
      } catch (error) {
        report(error.message)
        if (action === 'save') {
          input.select()
          return
        }
      }
    } else report(null)
    finished.current = true
    rename(false)
    if (action !== 'blur') heading.current?.focus({ preventScroll: true })
    if (nextData !== data) onChange(nextData)
  }
  return (
    <th
      scope="col"
      data-column={index}
      data-axis={axis}
      data-facet={facet}
      ref={heading}
      tabIndex={renaming ? -1 : 0}
      aria-description="Press Space to pick up this column. Use left for Y or down for X. Once plotted, use up or right for facets, C for color, S for size or H for shape. Enter drops and Escape cancels."
      aria-label={column.name}
      aria-sort={sorted ? (sort.direction === 1 ? 'ascending' : 'descending') : 'none'}
      title={'Drag ' + column.name + ' to the plot'}
      draggable={!renaming}
      onPointerDownCapture={() => {
        dragged.current = false
      }}
      onClickCapture={(e) => {
        if (dragged.current && e.detail > 0) {
          e.stopPropagation()
          e.preventDefault()
        }
      }}
      onDragStart={(e) => {
        if (renaming) return
        dragged.current = true
        e.dataTransfer.setData(dragKey, String(index))
        e.dataTransfer.effectAllowed = 'copy'
        setDragging(index)
      }}
      onDragEnd={() => setDragging(null)}
    >
      <div className="ds-heading">
        <span className="ds-col-tools">
          <LuGripVertical aria-hidden="true" />
          <button
            type="button"
            className="ds-type-switch"
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={toggleType}
          >
            <Type col={column} />
          </button>
          <HeaderChart {...{ data, indices, index }} />
          {(axis || facet) && (
            <b title={axis ? axis + ' axis' : facet === 'Row' ? 'Row facet' : 'Column facet'}>
              {axis ?? facet}
            </b>
          )}
          <Menu
            label={'Sort ' + column.name}
            className="ds-sort"
            items={items}
            trigger={sorted ? sort.direction === 1 ? <LuArrowUp /> : <LuArrowDown /> : <LuChevronDown />}
          />
        </span>
        {renaming ? (
          <input
            className="ds-rename"
            aria-label={'New name for ' + column.name}
            defaultValue={column.name}
            autoFocus
            onFocus={(e) => e.target.select()}
            onBlur={(e) => finish(e.target, 'blur')}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault()
                finish(e.target, e.key === 'Escape' ? 'cancel' : 'save')
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="ds-col-name"
            aria-label={'Rename ' + column.name}
            title={column.name + ' · Click to rename or drag to the plot'}
            onClick={() => {
              report(null)
              finished.current = false
              rename(true)
            }}
          >
            {column.name}
          </button>
        )}
      </div>
    </th>
  )
}

function JumpList({ columns, onPick, onDelete }) {
  const [query, search] = useState('')
  const input = useRef()
  useEffect(() => {
    input.current?.focus()
  }, [])
  const matches = columns
    .map((col, i) => ({ col, i }))
    .filter(({ col }) => col.name.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()))
  return (
    <>
      {columns.length > 8 ? (
        <input
          ref={input}
          type="search"
          aria-label="Find a column"
          placeholder="Find a column"
          className="field ds-find"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && matches.length) onPick(matches[0].i)
          }}
        />
      ) : (
        <div className="popup-heading">Jump to column</div>
      )}
      {matches.map(({ col, i }) => (
        <button key={i} onClick={() => onPick(i)}>
          <Type col={col} />
          <span>{col.name}</span>
        </button>
      ))}
      {!matches.length && <div className="popup-heading">No matching columns</div>}
      {!query && columns.length > 1 && (
        <button className="ds-delete-column" onClick={onDelete}>
          <LuTrash2 />
          Delete variable…
        </button>
      )}
    </>
  )
}

// Move by one complete header, even after manual scrolling or resizing.
// The pinned row number must never obscure the destination column.
function ColumnNavigator({ columns, scroll, onDelete }) {
  const [edges, setEdges] = useState({ first: true, last: false })
  useEffect(() => {
    const el = scroll.current
    function update() {
      const first = el.scrollLeft < 1,
        last = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
      setEdges((prev) => (prev.first === first && prev.last === last ? prev : { first, last }))
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    observer.observe(el.querySelector('table'))
    el.addEventListener('scroll', update)
    update()
    return () => {
      el.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [scroll])
  function go({ index, direction }) {
    const el = scroll.current
    const [corner, ...cells] = el.querySelectorAll('thead th')
    const left = corner.getBoundingClientRect().right
    const offsets = cells.map((th) => th.getBoundingClientRect().left - left)
    if (direction)
      index = direction > 0 ? offsets.findIndex((x) => x > 1) : offsets.findLastIndex((x) => x < -1)
    if (index < 0) return
    el.scrollLeft += offsets[index]
    if (!direction) cells[index].focus({ preventScroll: true })
  }
  return (
    <div className="ds-columns">
      <Menu
        label="Jump to column"
        className="ds-jump"
        trigger={
          <>
            <LuColumns />
            Columns
            <LuChevronDown />
          </>
        }
      >
        {(close) => (
          <JumpList
            columns={columns}
            onDelete={() => {
              close()
              onDelete()
            }}
            onPick={(index) => {
              close()
              go({ index })
            }}
          />
        )}
      </Menu>
      {!(edges.first && edges.last) && (
        <>
          <IconButton
            label="Scroll columns left"
            disabled={edges.first}
            onClick={() => go({ direction: -1 })}
          >
            <LuChevronLeft />
          </IconButton>
          <IconButton
            label="Scroll columns right"
            disabled={edges.last}
            onClick={() => go({ direction: 1 })}
          >
            <LuChevronRight />
          </IconButton>
        </>
      )}
    </div>
  )
}

export function DataView({
  data,
  onChange,
  indices,
  onFilter,
  focusRow,
  focusToken,
  onRowSelect,
  notify,
  axes = { x: -1, y: -1 },
  facets = { row: -1, col: -1 },
  setDragging,
  filters = [],
  onClearFilter,
}) {
  const { rows, columns } = data
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [sort, setSort] = useState(null)
  const [columnDialog, setColumnDialog] = useState(null)
  const [problem, setProblem] = useState(null)
  const report = (message) => setProblem(message ? { message, data } : null)
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState(new Set())
  const [editing, setEditing] = useState(null)
  const [target, setTarget] = useState(null)
  const scroll = useRef(null)

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    const found = needle
      ? indices.filter((i) =>
          rows[i].some((value) => value != null && String(value).toLocaleLowerCase().includes(needle)),
        )
      : indices
    if (!sort || !columns[sort.index]) return found
    return [...found].sort((a, b) => {
      const x = rows[a][sort.index]
      const y = rows[b][sort.index]
      if (x == null || y == null) return (x == null) - (y == null)
      return sort.direction * (typeof x === 'number' ? x - y : collator.compare(x, y))
    })
  }, [indices, rows, columns, query, sort])
  const last = Math.max(0, Math.ceil(visible.length / pageSize) - 1)
  const current = Math.min(page, last)
  const start = current * pageSize
  const slice = visible.slice(start, start + pageSize)
  const allChecked = !!slice.length && slice.every((i) => selected.has(i))

  useEffect(() => {
    setSelected((previous) => (previous.size ? new Set() : previous))
  }, [rows, query, current, indices, sort])
  // Returning to the sample dataset brings its assigned columns into view.
  useLayoutEffect(() => {
    if (!data.sample) return
    const grid = scroll.current
    const first = grid.querySelector('thead th[data-axis]')
    if (first) grid.scrollLeft = first.offsetLeft - grid.querySelector('thead th').offsetWidth
  }, [])
  useLayoutEffect(() => {
    if (focusRow == null) return
    // Only a click in the graph requests a scroll. A cell click also sets
    // focusRow, but should not interrupt a search or recenter the table.
    if (query && !visible.includes(focusRow)) {
      setQuery('')
      setSearching(false)
      notify('Cleared the row search to show the selected observation.')
    }
    setTarget({ row: focusRow })
  }, [focusToken])
  useLayoutEffect(() => {
    scroll.current.scrollTop = 0
  }, [current, query, sort])
  useLayoutEffect(() => {
    if (!target) return
    const pos = visible.indexOf(target.row)
    if (pos !== -1 && Math.floor(pos / pageSize) !== current) {
      setPage(Math.floor(pos / pageSize))
      return
    }
    if (pos !== -1) {
      const tr = scroll.current.querySelector('[data-row="' + target.row + '"]')
      const el = target.col == null ? tr : tr?.cells[target.col + 1]
      if (target.col == null && tr) {
        const grid = scroll.current
        const headerHeight = grid.querySelector('thead').offsetHeight
        const pinned = tr.cells[0].offsetWidth
        const plotted = [axes.y, axes.x].filter((i) => i >= 0).map((i) => tr.cells[i + 1])
        // Show both coordinates when they fit; otherwise prioritize Y.
        if (plotted.length) {
          const left = Math.min(...plotted.map((el) => el.offsetLeft))
          const right = Math.max(...plotted.map((el) => el.offsetLeft + el.offsetWidth))
          if (right - left > grid.clientWidth - pinned) grid.scrollLeft = plotted[0].offsetLeft - pinned
          else if (left < grid.scrollLeft + pinned) grid.scrollLeft = left - pinned
          else if (right > grid.scrollLeft + grid.clientWidth) grid.scrollLeft = right - grid.clientWidth
        }
        grid.scrollTop +=
          tr.getBoundingClientRect().top -
          grid.getBoundingClientRect().top -
          (grid.clientHeight + headerHeight - tr.offsetHeight) / 2
      } else {
        el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        if (target.edit) setEditing(target)
        else el?.focus({ preventScroll: true })
      }
    } else if (target.edit) notify('The new row is hidden by your filters.')
    setTarget(null)
  }, [target, visible, current])

  function toggle(ids, checked) {
    const next = new Set(selected)
    for (const i of ids) checked ? next.add(i) : next.delete(i)
    setSelected(next)
  }
  function updateCell(row, col, value, move) {
    setEditing(null)
    if (value !== rows[row][col]) {
      const next = rows.slice()
      next[row] = rows[row].slice()
      next[row][col] = value
      onChange({ ...data, rows: next })
    }
    if (!move) return
    let pos = visible.indexOf(row)
    if (move === 'down') pos++
    if (move === 'up') pos--
    if (move === 'right') col++
    if (move === 'left') col--
    if (col === columns.length) {
      col = 0
      pos++
    }
    if (col < 0) {
      col = columns.length - 1
      pos--
    }
    setTarget({ row: visible[pos] ?? row, col })
  }
  function cellKey(e, row, col) {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const { key } = e
    if (key.startsWith('Arrow')) {
      updateCell(row, col, rows[row][col], key.slice(5).toLowerCase())
    } else if (key === 'Delete' || key === 'Backspace') {
      updateCell(row, col, null, 'stay')
    } else if (key === 'Enter' || key === 'F2' || key.length === 1) {
      setEditing({ row, col, initial: key.length === 1 ? key : null })
    } else return
    e.preventDefault()
  }
  function addRow() {
    setQuery('')
    setSort(null)
    setTarget({ row: rows.length, col: 0, edit: true })
    onChange({ ...data, rows: [...rows, columns.map(() => null)] })
  }
  function removeRows() {
    onChange({ ...data, rows: rows.filter((_, i) => !selected.has(i)) })
    notify(count(selected.size) + (selected.size === 1 ? ' row deleted.' : ' rows deleted.'))
  }
  function removeColumn(index) {
    const omit = (array) => array.filter((_, i) => i !== index)
    setSort(null)
    onChange({ ...data, columns: omit(columns), rows: rows.map(omit) }, index)
    notify('Variable deleted.')
  }
  function exportCSV() {
    const csv = toCSV({ columns, rows: visible.map((i) => rows[i]) })
    download(csv, 'text/csv;charset=utf-8', data.name.replace(/\.csv$/i, '') + '.csv')
  }
  function sortBy(index, direction) {
    setSort(direction && { index, direction })
    setPage(0)
  }
  return (
    <section className="ds-view" aria-label="Data table">
      <header className="ds-title">
        <div className="ds-name">
          <DatasetIcon sample={data.sample} />
          <div>
            <h2 title={data.name}>{data.name}</h2>
            <span>{dimensions(data)}</span>
          </div>
        </div>
        <div className="ds-actions">
          <IconButton
            label="Search rows"
            aria-pressed={searching}
            onClick={() => {
              setSearching(!searching)
              setQuery('')
            }}
          >
            <LuSearch />
          </IconButton>
          <button
            className="ds-filter"
            aria-label="Filters"
            title="Filter rows in the grid and plot"
            onClick={onFilter}
            aria-pressed={filters.length > 0}
          >
            <LuFilter />
            <span>Filters</span>
            {filters.length > 0 && <b>{filters.length}</b>}
          </button>
          <Menu
            className="icon-btn"
            label="Add row or variable"
            trigger={<LuPlus />}
            items={[
              { label: 'Add row', onClick: addRow },
              { label: 'Add variable', onClick: () => setColumnDialog('add') },
            ]}
          />
          <IconButton
            label="Export CSV"
            disabled={!visible.length}
            title="Download matching rows as CSV"
            onClick={exportCSV}
          >
            <LuDownload />
          </IconButton>
        </div>
      </header>
      <div className="ds-card">
        <div className="ds-tools">
          {searching ? (
            <label className="ds-search">
              <LuSearch />
              <input
                type="search"
                value={query}
                aria-label="Search rows"
                placeholder="Search rows in this table"
                autoFocus
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPage(0)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setQuery('')
                    setSearching(false)
                  }
                }}
              />
              <IconButton
                label="Close row search"
                onClick={() => {
                  setQuery('')
                  setSearching(false)
                }}
              >
                <LuX />
              </IconButton>
            </label>
          ) : (
            <ColumnNavigator
              columns={columns}
              scroll={scroll}
              onDelete={() => setColumnDialog('delete')}
            />
          )}
          {!!selected.size ? (
            <button className="ds-danger" onClick={removeRows} disabled={selected.size >= rows.length}>
              <LuTrash2 /> Delete {count(selected.size)}
            </button>
          ) : (
            !searching && <span className="ds-hint">Drag a header to the plot</span>
          )}
        </div>
        {problem?.data === data && (
          <div className="ds-column-error" role="alert">
            <span>{problem.message}</span>
            <IconButton label="Dismiss column error" onClick={() => report(null)}>
              <LuX />
            </IconButton>
          </div>
        )}
        {(filters.length > 0 || sort) && (
          <div className="ds-chips">
            {sort && (
              <button onClick={() => setSort(null)} title="Clear sort">
                {sort.direction === 1 ? <LuArrowUp /> : <LuArrowDown />}
                <span>{columns[sort.index]?.name}</span>
                <LuX />
              </button>
            )}
            {filters.map(({ index, op, value }, i) => {
              const label =
                columns[index]?.name +
                ' ' +
                ({
                  eq: '=',
                  ne: '≠',
                  lt: '<',
                  le: '≤',
                  gt: '>',
                  ge: '≥',
                  missing: 'is missing',
                  present: 'is present',
                  contains: 'contains',
                }[op] ?? op) +
                ' ' +
                (value ?? '')
              return (
                <button
                  key={i}
                  title={'Remove filter · ' + label}
                  aria-label={'Remove filter · ' + label}
                  onClick={() => onClearFilter(i)}
                >
                  <span>{label}</span>
                  <LuX />
                </button>
              )
            })}
          </div>
        )}
        <div className="ds-scroll" ref={scroll}>
          <table className="ds-table" aria-label={data.name}>
            <colgroup>
              <col style={{ width: 54 }} />
              {columns.map((column, i) => (
                <col
                  key={i}
                  style={{ width: Math.min(220, Math.max(112, 20 + 6.7 * column.name.length)) }}
                />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col">
                  <div>
                    <input
                      type="checkbox"
                      aria-label="Select rows on this page"
                      checked={allChecked}
                      disabled={!slice.length}
                      onChange={(e) => toggle(slice, e.target.checked)}
                    />
                    #
                  </div>
                </th>
                {columns.map((column, index) => (
                  <ColumnHeader
                    key={index}
                    {...{
                      index,
                      data,
                      indices,
                      axes,
                      facets,
                      sort,
                      sortBy,
                      setDragging,
                      onChange,
                      report,
                    }}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {slice.map((row, ri) => (
                <tr
                  key={row}
                  data-row={row}
                  onClick={(e) => {
                    if (!e.target.matches('input')) onRowSelect(row)
                  }}
                  onFocus={(e) => {
                    if (!e.target.matches('input')) onRowSelect(row)
                  }}
                  className={row === focusRow ? 'ds-focused' : selected.has(row) ? 'ds-highlight' : ''}
                >
                  <th scope="row">
                    <div>
                      <input
                        type="checkbox"
                        checked={selected.has(row)}
                        aria-label={'Select row ' + (row + 1)}
                        onChange={(e) => toggle([row], e.target.checked)}
                      />
                      {row + 1}
                    </div>
                  </th>
                  {columns.map((column, col) => {
                    const value = rows[row][col]
                    const label = column.name + ', row ' + (row + 1)
                    const active = editing?.row === row && editing.col === col
                    return (
                      <td
                        key={col}
                        className={'ds-' + column.type}
                        title={value == null ? 'Missing' : String(value)}
                        tabIndex={ri === 0 && col === 0 ? 0 : -1}
                        onKeyDown={(e) => cellKey(e, row, col)}
                        onClick={() => {
                          if (!active) setEditing({ row, col })
                        }}
                      >
                        {active ? (
                          <CellEditor
                            label={label}
                            value={value}
                            type={column.type}
                            initial={editing.initial}
                            notify={notify}
                            onDone={(next, move) => updateCell(row, col, next, move)}
                          />
                        ) : (
                          (value ?? (
                            <span aria-label="Missing" className="ds-missing">
                              —
                            </span>
                          ))
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && (
            <div className="ds-empty">
              <LuSearch />
              No matching rows
              <button className="btn" onClick={query ? () => setQuery('') : onFilter}>
                {query ? 'Clear search' : 'Edit filters'}
              </button>
            </div>
          )}
        </div>
        <footer className="ds-pager">
          <span>
            {visible.length ? count(start + 1) + '–' + count(start + slice.length) : '0'} of{' '}
            {count(visible.length)} rows
            {visible.length !== rows.length && ' shown'}
          </span>
          {last > 0 && (
            <nav aria-label="Data pages">
              <button
                className="icon-btn"
                disabled={!current}
                aria-label="First page"
                onClick={() => setPage(0)}
              >
                <LuChevronFirst />
              </button>
              <button
                className="icon-btn"
                disabled={!current}
                aria-label="Previous page"
                onClick={() => setPage(current - 1)}
              >
                <LuChevronLeft />
              </button>
              <span>
                {current + 1} / {last + 1}
              </span>
              <button
                className="icon-btn"
                disabled={current === last}
                aria-label="Next page"
                onClick={() => setPage(current + 1)}
              >
                <LuChevronRight />
              </button>
              <button
                className="icon-btn"
                disabled={current === last}
                aria-label="Last page"
                onClick={() => setPage(last)}
              >
                <LuChevronLast />
              </button>
            </nav>
          )}
        </footer>
      </div>
      {columnDialog === 'add' && (
        <AddColumnDialog
          data={data}
          onClose={() => setColumnDialog(null)}
          onSave={(next, computed, message) => {
            if (slice.length) setTarget({ row: slice[0], col: columns.length, edit: !computed })
            setColumnDialog(null)
            onChange(next)
            if (message) notify(message)
          }}
        />
      )}
      {columnDialog === 'delete' && (
        <DeleteColumnDialog
          columns={columns}
          onClose={() => setColumnDialog(null)}
          onDelete={(index) => {
            setColumnDialog(null)
            removeColumn(index)
          }}
        />
      )}
    </section>
  )
}

const sources = [
  ['file', LuFileSpreadsheet, 'CSV file'],
  ['sheet', LuLink2, 'Google Sheets'],
  ['paste', LuClipboardPaste, 'Paste data'],
]

function Preview({ data, name, onRename, onReset }) {
  return (
    <div className="ds-preview">
      <label>
        Dataset name
        <input className="field" value={name} onChange={(e) => onRename(e.target.value)} />
      </label>
      <div>
        <span>{dimensions(data)}</span>
        <button type="button" onClick={onReset}>
          Change source
        </button>
      </div>
      <section>
        <table aria-label="First five data rows">
          <thead>
            <tr>
              {data.columns.map((col, i) => (
                <th key={i} title={col.name}>
                  <Type col={col} /> {col.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.slice(0, 5).map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td key={j}>{v ?? <span className="ds-missing">—</span>}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

export function ImportDialog({ onImport, onClose, loadPenguins, file, inline = false }) {
  const [source, setSource] = useState('file')
  const [url, setUrl] = useState('')
  const [paste, setPaste] = useState('')
  const [preview, setPreview] = useState(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const controller = useRef(null)
  const input = useRef(null)

  function reset(next) {
    controller.current?.abort()
    setSource(next)
    setBusy(false)
    setPreview(null)
    setError('')
    setOver(false)
  }
  async function load(type, selectedFile) {
    reset(type)
    controller.current = new AbortController()
    const { signal } = controller.current
    setBusy(true)
    try {
      let data
      if (type === 'file') {
        if (!selectedFile || !/\.(csv|tsv|txt)$/i.test(selectedFile.name)) {
          throw new Error('Choose a CSV, TSV or plain-text file.')
        }
        const text = await selectedFile.text()
        if (signal.aborted) return
        data = parseCSV(text, selectedFile.name.replace(/\.[^.]+$/, '') || 'Untitled')
      } else if (type === 'sheet') {
        data = await importGoogleSheet(url.trim(), { signal })
      } else {
        data = parseCSV(paste, 'Pasted data')
      }
      if (signal.aborted) return
      setName(data.name)
      setPreview(data)
    } catch (err) {
      if (!signal.aborted) setError(err.message)
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }
  useEffect(() => {
    if (file) load('file', file)
    return () => controller.current?.abort()
  }, [file])

  function submit(e) {
    e.preventDefault()
    if (busy) return
    if (preview) onImport({ ...preview, name: name.trim() || preview.name })
    else if (source === 'file') input.current.click()
    else load(source)
  }
  function cancel() {
    if (inline) reset('file')
    onClose()
  }
  const form = (
    <form
      className="ds-form ds-import"
      onSubmit={submit}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          e.stopPropagation()
          setOver(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOver(false)
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.stopPropagation()
          e.preventDefault()
          load('file', e.dataTransfer.files[0])
        }
      }}
    >
      {preview ? (
        <Preview data={preview} name={name} onRename={setName} onReset={() => reset(source)} />
      ) : (
        <>
          <div className="ds-tabs">
            {sources.map(([value, Icon, label]) => (
              <button
                type="button"
                key={value}
                aria-pressed={source === value}
                onClick={() => reset(value)}
              >
                <Icon />
                {label}
              </button>
            ))}
          </div>
          {source === 'file' && (
            <>
              <input
                type="file"
                hidden
                ref={input}
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
                onChange={(e) => {
                  if (e.target.files.length) load('file', e.target.files[0])
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                className={'ds-drop' + (over ? ' is-over' : '')}
                onClick={() => input.current.click()}
              >
                <LuFileUp />
                <strong>{busy ? 'Reading file…' : 'Drop a CSV file here'}</strong>
                <span>
                  or <b>choose a file</b> from your device
                </span>
              </button>
              <p>Use the first row for variable names. Files stay in this browser.</p>
            </>
          )}
          {source === 'sheet' && (
            <>
              <label>
                Google Sheets link
                <input
                  type="url"
                  className="field"
                  required
                  value={url}
                  placeholder="https://docs.google.com/spreadsheets/d/…"
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
              <p>
                Paste a public link to the tab you want to import. For a private sheet, download the tab
                as a CSV and open it here.
              </p>
            </>
          )}
          {source === 'paste' && (
            <>
              <label>
                Table with variable names in the first row
                <textarea
                  className="field"
                  required
                  value={paste}
                  placeholder={'Group\tScore\nA\t84\nB\t91'}
                  onChange={(e) => setPaste(e.target.value)}
                />
              </label>
              <p>Copy cells from a spreadsheet or paste comma-separated text.</p>
            </>
          )}
        </>
      )}
      {error && (
        <div className="ds-error" role="alert">
          {error}
        </div>
      )}
      {(preview || source !== 'file') && (
        <footer>
          <button type="button" className="btn" onClick={cancel}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'Reading sheet…' : preview ? 'Import data' : 'Preview data'}
          </button>
        </footer>
      )}
      {!preview && (
        <button type="button" className="ds-sample" onClick={() => onImport(loadPenguins())}>
          <DatasetIcon sample />
          <span>
            <strong>Palmer Penguins</strong>
            <small>Sample dataset · 344 rows · 8 variables</small>
          </span>
          <LuChevronRight />
        </button>
      )}
    </form>
  )
  return inline ? (
    <main className="empty-workspace">
      <section className="card">
        <h1>Open a dataset</h1>
        {form}
      </section>
    </main>
  ) : (
    <Modal className="ds-dialog ds-import-dialog" title="Import data" onClose={onClose}>
      {form}
    </Modal>
  )
}
