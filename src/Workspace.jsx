import React, { useState, useMemo, useRef, useLayoutEffect } from 'react'
import {
  LuChevronDown,
  LuGripVertical,
  LuX,
  LuPlus,
  LuArrowRightLeft,
  LuArrowLeft,
  LuAlertCircle,
  LuInfo,
  LuCode2,
} from 'react-icons/lu'
import { Menu, Modal, DropSlot, IconButton } from './ui.jsx'
import {
  fmt,
  levels,
  short,
  pairMethods,
  propMethods,
  analyzeWorkspace,
  regressionDiagnostics,
  fits,
  eda,
} from './analysis.js'
import { PlotTabs } from './WorkspaceTabs.jsx'
import { plotNames } from './workspaceState.js'
import { DataView } from './DataView.jsx'
import { regressionColumns } from './column.js'
import { CodePanel } from './CodePanel.jsx'
import { Chart, Blank, currentPlot } from './Chart.jsx'
import { SampleTables } from './SampleTables.jsx'
import { Results, Interpretation, Settings } from './Results.jsx'

import { useColumnDrag } from './useColumnDrag.js'
import { LeftOut } from './LeftOut.jsx'
import { rowsOut } from './leftOut.js'
import { facetsOf, placeFacet } from './facets.js'
import { axesOf, hasAxis, place, plotFor, studyFor, visualRoles } from './axes.js'
import { channels, encodingError, usesBars } from './encodings.js'
import { Explore, Calculation, ModelStatistics } from './Explore.jsx'
import { plotGuide } from './statistics.js'
import { summarySelection } from './summaryTables.js'

export const operators = {
  eq: 'is',
  ne: 'is not',
  lt: '<',
  le: '≤',
  gt: '>',
  ge: '≥',
  contains: 'contains',
  present: 'is present',
  missing: 'is missing',
}
export function Filters({ data, initial, onClose, apply }) {
  function fresh(index = 0) {
    return { index, op: 'eq', value: '' }
  }
  const [items, set] = useState(initial.length ? initial : [fresh()])
  const patch = (i, diff) => set(items.map((f, j) => (i === j ? { ...f, ...diff } : f)))
  return (
    <Modal title="Filter rows" className="filters" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          apply(items)
        }}
      >
        <p className="muted">
          Use rows that meet every condition. Filters apply to this plot tab and its view of the table.
        </p>
        {items.map(({ index, op, value }, i) => {
          const num = data.columns[index].type === 'number'
          return (
            <div className="filter-row" key={i}>
              <select
                className="field"
                aria-label="Filter variable"
                value={index}
                onChange={(e) => patch(i, fresh(+e.target.value))}
              >
                {data.columns.map((col, j) => (
                  <option value={j} key={j}>
                    {col.name}
                  </option>
                ))}
              </select>
              <select
                className="field"
                aria-label="Condition"
                value={op}
                onChange={(e) => patch(i, { op: e.target.value, value: '' })}
              >
                {Object.entries(operators)
                  .filter(([o]) => (num ? o !== 'contains' : !['lt', 'le', 'gt', 'ge'].includes(o)))
                  .map(([o, name]) => (
                    <option key={o} value={o}>
                      {name}
                    </option>
                  ))}
              </select>
              {['present', 'missing'].includes(op) ? (
                <span />
              ) : !num && op !== 'contains' ? (
                <select
                  className="field"
                  required
                  aria-label="Filter value"
                  value={value}
                  onChange={(e) => patch(i, { value: e.target.value })}
                >
                  <option value="">Select…</option>
                  {levels(data, index).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              ) : (
                <input
                  className="field"
                  type={num ? 'number' : 'text'}
                  step="any"
                  required
                  aria-label="Filter value"
                  value={value}
                  onChange={(e) => patch(i, { value: e.target.value })}
                />
              )}
              <IconButton label="Remove condition" onClick={() => set(items.filter((_, j) => i !== j))}>
                <LuX />
              </IconButton>
            </div>
          )
        })}
        <div className="between">
          <button type="button" className="link" onClick={() => set([...items, fresh()])}>
            <LuPlus /> Add condition
          </button>
          <button type="button" className="link" onClick={() => apply([])}>
            Clear filters
          </button>
        </div>
        <button className="btn primary">Apply filters</button>
      </form>
    </Modal>
  )
}
function StudyControls({ a, assign, update }) {
  const { data, c, method, r } = a
  const { wide } = c
  const event = propMethods.includes(method) ? (
    <Menu
      label="Event"
      className="var-slot category"
      trigger={
        <>
          {a.success ?? c.success ?? 'Select outcome'}
          <LuChevronDown />
        </>
      }
      items={levels(data, c.y).map((s) => ({
        label: s,
        selected: s === a.success,
        onClick: () => update({ success: s }),
      }))}
    />
  ) : null

  const swap = (
    <IconButton label="Reverse difference" onClick={() => update({ reverse: !c.reverse })}>
      <LuArrowRightLeft />
    </IconButton>
  )
  const additional = data.columns
    .map((col, i) => ({ col, i }))
    .filter(({ col, i }) => col.type === 'number' && ![c.x, c.y, ...c.extras].includes(i))
  return (
    <>
      {event && (
        <div className="row event">
          Count {short(a.yName)} equal to {event}
        </div>
      )}
      {method === 'regression' && (
        <div className="row predictors">
          {c.extras.map((j, k) => (
            <DropSlot
              key={k}
              label="Predictor"
              target={'extra-' + k}
              data={data}
              value={j}
              onClear={() => assign('extra', -1, k)}
            />
          ))}
          {additional.length > 0 && (
            <DropSlot
              label="Add predictor"
              data={data}
              target="extra"
              placeholder="Drop a quantitative predictor here"
            />
          )}
        </div>
      )}
      {method === 'pairedT' && (
        <span>
          Paired differences · {short(a.yName)} − {short(a.xName)}
        </span>
      )}
      {wide && <span>Independent samples</span>}
      {pairMethods.includes(method) && !wide && (a.choices?.length > 2 || c.pair) ? (
        <div className="diff-order">
          {[0, 1].map((i) => {
            const selected = c.reverse ? 1 - i : i
            return (
              <React.Fragment key={i}>
                {i === 1 && ' − '}
                <select
                  className="field"
                  aria-label={i === 0 ? 'First group' : 'Second group'}
                  value={c.pair?.[selected] ?? ''}
                  onChange={(e) => {
                    const pair = [...(c.pair ?? [null, null])]
                    pair[selected] = e.target.value
                    update({ pair })
                  }}
                >
                  <option value="" disabled>
                    Group {i + 1}
                  </option>
                  {a.choices?.map((g) => (
                    <option key={g} disabled={g === c.pair?.[1 - selected]} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                {r && !a.strata && <span>(n = {r.tables[0].rows[i][1]})</span>}
              </React.Fragment>
            )
          })}
          {r && swap}
        </div>
      ) : (
        pairMethods.includes(method) &&
        r && (
          <div className="diff-order">
            <span>
              {r.groups[0]}
              {!a.strata && ' (n = ' + r.tables[0].rows[0][1] + ')'}
            </span>{' '}
            −{' '}
            <span>
              {r.groups[1]}
              {!a.strata && ' (n = ' + r.tables[0].rows[1][1] + ')'}
            </span>{' '}
            {swap}
          </div>
        )
      )}
    </>
  )
}

function Divider({ frame, stacked, split, setSplit }) {
  const size = stacked ? 'height' : 'width'
  const resize = (next) => setSplit(Math.max(20, Math.min(70, next)))
  return (
    <div
      className="divider"
      role="separator"
      tabIndex={0}
      aria-label="Resize data table"
      aria-orientation={stacked ? 'horizontal' : 'vertical'}
      aria-valuemin={20}
      aria-valuemax={70}
      aria-valuenow={split}
      title="Drag to resize the table. Double-click to reset."
      onDoubleClick={() => setSplit(39)}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const box = frame.current.getBoundingClientRect()
        resize(Math.round((100 * (stacked ? e.clientY - box.top : e.clientX - box.left)) / box[size]))
      }}
      onKeyDown={(e) => {
        if (e.key === 'Home') resize(20)
        else if (e.key === 'End') resize(70)
        else if (e.key === 'Enter') resize(39)
        else if (e.key === (stacked ? 'ArrowUp' : 'ArrowLeft')) resize(split - 3)
        else if (e.key === (stacked ? 'ArrowDown' : 'ArrowRight')) resize(split + 3)
        else return
        e.preventDefault()
      }}
    >
      <LuGripVertical />
    </div>
  )
}
export function Workspace({
  a,
  indices,
  shown,
  leftOut,
  filters,
  open,
  onChange,
  replace,
  update,
  notify,
  onFilter,
  dataset,
  dispatch,
}) {
  const { c, method, data, r, error } = a
  const [focusRow, focus] = useState(null)
  const [focusToken, refocus] = useState(0)
  const stage = useRef(null)
  const resultArea = useRef(null)
  const [split, setSplit] = useState(39)
  const [codeOpen, setCodeOpen] = useState(false)
  const [language, setLanguage] = useState('python')
  const [plotExport, setPlotExport] = useState(null)
  const codeToggle = useRef()
  const closeCode = () => {
    setCodeOpen(false)
    setPlotExport(null)
    codeToggle.current?.focus({ preventScroll: true })
  }
  const [stacked, setStacked] = useState(false)
  const frame = useRef(null)
  const viewData = (i) => {
    focus(i)
    refocus((n) => n + 1)
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setStacked(entry.contentRect.width < 650))
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (focusRow != null && !shown.includes(focusRow)) focus(null)
  }, [shown])

  const [settings, setSettings] = useState(false)
  const [fullSummary, setFullSummary] = useState(false)
  const { dragging, setDragging, hover, keyboard, events } = useColumnDrag(assign)
  useLayoutEffect(() => {
    if (dragging == null) return
    const pane = stage.current
    const target = pane.querySelector('.predictors') ?? pane.querySelector('.graph')
    pane.style.setProperty('--available', Math.max(140, pane.clientHeight - 24) + 'px')
    pane.scrollTop = 0
    // A tall grid can otherwise leave the bottom drop target below the fold.
    if (target)
      pane.scrollTop = Math.max(
        0,
        target.getBoundingClientRect().bottom - pane.getBoundingClientRect().bottom + 12,
      )
  }, [dragging])
  const leftOutRows = useMemo(() => {
    const out = rowsOut(leftOut)
    return shown.filter((i) => out.has(i))
  }, [shown, leftOut])
  const axes = axesOf(c)
  const facets = facetsOf(c)
  const blank = !hasAxis(c)
  const exploring = eda.includes(method)
  const selected = exploring ? summarySelection(a) : null
  const plotOnly = selected?.picked === 0
  function change(next) {
    stage.current.scrollTop = 0
    replace(plotFor(data, next, c))
  }
  function assign(role, i, k) {
    if (['x', 'y'].includes(role)) {
      if (i !== axes[role]) change(place(axes, role, i))
    } else if (blank) {
      return
    } else if (role === 'row' || role === 'col' || channels.includes(role)) {
      const facet = role === 'row' || role === 'col'
      const warning = !facet && encodingError(data, role, i, currentPlot(a))
      if (warning) return notify(warning)
      const diff = facet ? { facets: placeFacet(facets, role, i) } : { [role]: i }
      if (i === (facet ? facets[role] : c[role])) return
      update({
        ...diff,
        ...(c.exploration && { exploration: { ...c.exploration, ...diff } }),
      })
    } else if (role === 'extra') {
      const extras = c.extras.filter((_, j) => j !== k)
      if (i >= 0) {
        if (!fits(data.columns[i], 'number')) return notify('Choose a number for a predictor.')
        if ([c.x, c.y, ...extras].includes(i)) return notify('That variable is already in the model.')
        extras.splice(k ?? extras.length, 0, i)
      }
      update({ extras, plot: '' })
    }
  }
  const choose = (id, params = {}) => {
    const next = studyFor(data, c, id)
    const config = { ...next, ...params, exploration: exploring ? c : c.exploration }
    if (id === 'oneZ') return setSettings(config)
    replace(config)
  }
  const back = () =>
    replace({
      ...(c.exploration ?? plotFor(data, axes, c)),
      facets,
      confidence: c.confidence,
      ...visualRoles(data, c),
      ...(r?.success != null && { event: r.success }),
      ...(!c.wide &&
        pairMethods.includes(method) &&
        r?.groups?.length === 2 && { summaryPair: r.groups }),
    })
  useLayoutEffect(() => {
    if (exploring) stage.current.scrollTop = 0
    else resultArea.current?.scrollIntoView({ block: 'nearest' })
  }, [exploring, method, dataset.plotId])
  const [detailKey, setDetailKey] = useState(null)
  const entries = exploring ? undefined : a.strata?.entries
  const keyFor = (i) => JSON.stringify([dataset.plotId, a.strata.columns, entries[i].values])
  const selectedEntry = useMemo(() => {
    if (!entries) return
    const chosen = detailKey == null ? -1 : entries.findIndex((entry, i) => keyFor(i) === detailKey)
    return chosen >= 0
      ? chosen
      : Math.max(
          0,
          entries.findIndex((entry) => entry.analysis.r),
        )
  }, [entries, detailKey])
  const selectEntry = entries ? (i) => setDetailKey(keyFor(i)) : undefined
  const detail = entries ? entries[selectedEntry].analysis : a
  const groupLabel =
    entries &&
    a.strata.columns
      .map((j, k) => data.columns[j].name + ' = ' + entries[selectedEntry].values[k])
      .join(' · ')

  const chart = useMemo(() => {
    if (!exploring && error)
      return analyzeWorkspace(data, c.exploration ?? plotFor(data, axes, c), indices)
    if (!entries) return a
    const type = currentPlot(a)
    if (type === 'Residual plot' || type === 'Fitted vs. observed') {
      const diagnostic = regressionDiagnostics(a)
      return diagnostic.points.length
        ? diagnostic
        : analyzeWorkspace(data, plotFor(data, axes, c), indices)
    }
    return a
  }, [a, indices])
  const guide = useMemo(() => (exploring ? plotGuide(chart) : null), [exploring, chart])
  const full = (n) => fmt(n) + (c.wide ? (n === 1 ? ' value' : ' values') : n === 1 ? ' row' : ' rows')
  const observations = chart.r?.n ?? r?.n
  const { omitted, missing } = chart
  const observationInfo = r && (
    <Menu className="icon-btn n-info" align="right" label="Observations used" trigger={<LuInfo />}>
      <div className="row-info">
        <b>{full(observations)} used</b>
        <p>
          {fmt(missing)} excluded for missing values.{' '}
          {omitted > 0 && fmt(omitted) + ' outside the chosen groups. '}
          {fmt(data.rows.length - shown.length)} rows filtered out.
          {shown.length > indices.length && ' ' + fmt(shown.length - indices.length) + ' left out by you.'}
        </p>
        {a.strata && (
          <p>Each combination of categorical facets, color and shape is analyzed separately.</p>
        )}
        {observations < r.n && <p>Diagnostics exclude groups without a fitted model.</p>}
      </div>
    </Menu>
  )
  return (
    <>
      <div
        ref={frame}
        {...events}
        className={'workspace' + (dragging != null ? ' dragging' : '')}
        style={{ '--split': split + '%' }}
      >
        {keyboard && (
          <div className="keyboard-drag" role="status">
            {data.columns[dragging].name} ·{' '}
            {hover
              ? {
                  col: 'Column facets',
                  row: 'Row facets',
                  x: 'X axis',
                  y: 'Y axis',
                  color: 'Color',
                  size: 'Size',
                  shape: 'Shape',
                  extra: 'Predictor',
                }[hover] + ' · Enter to drop'
              : blank
                ? 'Left for Y or down for X'
                : usesBars(currentPlot(a))
                  ? 'Arrows for edges, C for categorical color'
                  : 'Arrows for edges, C for color, S for size, H for shape'}{' '}
            · Esc to cancel
          </div>
        )}
        <div className="worksheet">
          <DataView
            {...{ data, axes, facets, setDragging, focusToken, focusRow, notify, filters, leftOut }}
            indices={shown}
            analyzed={indices}
            plotName={plotNames(dataset)[dataset.plots.findIndex((plot) => plot.id === dataset.plotId)]}
            onRowSelect={focus}
            onChange={(next, removed) => {
              if (next.rows.length !== data.rows.length) focus(null)
              onChange(next, removed)
            }}
            onFilter={() => open('filters')}
            onClearFilter={(i) => onFilter(filters.filter((_, j) => i !== j))}
          />
        </div>
        <Divider {...{ frame, stacked, split, setSplit }} />
        <main className="analysis-scroll" ref={stage} aria-label="Plot and statistics">
          <div className="analysis">
            <div className="workspace-head">
              <PlotTabs {...{ dataset, dispatch, notify }} />
              <div className="row head-actions">
                {r && !exploring && (
                  <button
                    className="link jump-to-results"
                    onClick={(e) => {
                      const panel = resultArea.current
                      panel?.scrollIntoView({ block: 'start' })
                      panel?.querySelector('button')?.focus({ preventScroll: true })
                    }}
                  >
                    Results
                    <LuChevronDown />
                  </button>
                )}
                <button
                  ref={codeToggle}
                  className="code-toggle"
                  aria-expanded={codeOpen}
                  aria-controls={codeOpen ? 'plot-code' : undefined}
                  title={codeOpen ? 'Hide plot code' : 'Show plot code'}
                  onClick={() => (codeOpen ? closeCode() : setCodeOpen(true))}
                >
                  <LuCode2 />
                  Code
                </button>
              </div>
            </div>
            <div
              key={dataset.plotId}
              role="tabpanel"
              id="Plot-panel"
              aria-labelledby={'Plot-' + dataset.plotId}
              className={'panels ' + (plotOnly ? 'plot-only' : exploring ? 'survey' : 'inference')}
            >
              {chart.r ? (
                <Chart
                  {...{ assign, dragging, hover, focusRow, observationInfo }}
                  guide={guide}
                  notify={notify}
                  onFigure={codeOpen ? setPlotExport : undefined}
                  a={chart}
                  onRow={viewData}
                  leftOutRows={leftOutRows}
                  update={
                    chart.method === method
                      ? update
                      : (diff) => update({ exploration: { ...chart.c, ...diff } })
                  }
                />
              ) : (
                <Blank {...{ a, indices, dragging, hover, assign }} invalid={!blank} />
              )}
              {!blank && <LeftOut {...{ leftOut, shown, focusRow, dispatch }} />}
              <div className="readout" ref={resultArea} tabIndex={-1}>
                {!exploring && (
                  <div className="study">
                    <StudyControls {...{ a, assign, update }} />
                  </div>
                )}
                {r &&
                  (method === 'regression' || method === 'correlation') &&
                  currentPlot(a) === 'Scatterplot' && <ModelStatistics {...{ a, update }} />}
                {error && !blank && (
                  <div className="card problem">
                    <LuAlertCircle />
                    <h2>{error}</h2>
                    <div className="row">
                      {exploring ? (
                        <button className="btn" onClick={() => open('filters')}>
                          Filters
                        </button>
                      ) : (
                        <>
                          <button className="btn" onClick={back}>
                            <LuArrowLeft />
                            Back to plot
                          </button>
                          <button className="btn" onClick={() => setSettings(true)}>
                            Analysis settings
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
                {exploring
                  ? !blank && (
                      <Explore
                        key={method + '-' + axes.x + '-' + axes.y + '-' + a.numeric}
                        {...{ a, choose, update, indices, selected }}
                        switchTo={(relationship) =>
                          dispatch({ type: 'selectSummary', individualFirst: !relationship })
                        }
                        onFull={() => setFullSummary(true)}
                      />
                    )
                  : !error && (
                      <Results
                        {...{ a, update, indices, detail, selectedEntry, selectEntry, groupLabel }}
                        onSaveColumn={(which) => {
                          // Use the whole analysis so every group's rows are filled.
                          const next = regressionColumns(data, a, which)
                          onChange(next)
                          notify(
                            'Added “' +
                              next.columns.at(-1).name +
                              '” to the worksheet. Rows not used in the fit are blank.',
                          )
                        }}
                        onBack={back}
                        settings={() => setSettings(true)}
                      />
                    )}
              </div>
            </div>
            {detail.r && !exploring && (
              <Interpretation a={detail} update={update} />
            )}
            {!exploring && <Calculation {...{ a, choose }} />}
            {!blank && selected && fullSummary && (
              <Modal className="report" title="Full summary" onClose={() => setFullSummary(false)}>
                <SampleTables {...{ a, indices }} full />
              </Modal>
            )}
            {settings && (
              <Settings
                a={settings === true ? a : { ...a, method: settings.method, c: settings }}
                update={settings === true ? update : replace}
                onClose={() => setSettings(false)}
              />
            )}
          </div>
        </main>
      </div>
      {codeOpen && (
        <CodePanel
          plotExport={!blank && chart.r ? plotExport : null}
          {...{ language, setLanguage }}
          close={closeCode}
        />
      )}
    </>
  )
}
