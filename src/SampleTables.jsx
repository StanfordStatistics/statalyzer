import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LuArrowRightLeft, LuX } from 'react-icons/lu'
import { ResultTable } from './AnalysisTable.jsx'
import { Confidence } from './Results.jsx'
import { IconButton } from './ui.jsx'
import { sampleTables, summarySelection } from './summaryTables.js'
import { changePercentage, percentageOptions, twoWayPercentages } from './statistics.js'
import {
  canCompare,
  comparesColumns,
  estimateColumns,
  intervalTable,
  cellTarget,
  sameEstimate,
  selectEstimate,
  selectionOrder,
} from './intervals.js'

function MeanDesign({ design, select }) {
  return (
    <div className="comparison-design">
      <b>How are these measurements related?</b>
      <p>Compare means only for quantities with the same units and meaning.</p>
      <div className="study-options">
        <button aria-pressed={design === 'paired'} onClick={() => select('paired')}>
          <b>Matched pairs</b>
          <span>One pair per row. Use complete pairs.</span>
        </button>
        <button aria-pressed={design === 'independent'} onClick={() => select('independent')}>
          <b>Independent samples</b>
          <span>Separate groups. Use all available cells.</span>
        </button>
      </div>
    </div>
  )
}

function ConfidencePanel({ a, target, confidence, change }) {
  const table = useMemo(() => intervalTable(a, target, confidence), [a, target, confidence])
  const panel = useRef(null)
  useLayoutEffect(() => {
    panel.current.scrollIntoView({ block: 'nearest' })
  }, [target])
  const pair = target.cells
  const close = (
    <IconButton label="Close confidence interval" onClick={() => change({ interval: null })}>
      <LuX />
    </IconButton>
  )
  const setDesign = (design) => change({ interval: { ...target, design } })
  const reverse = () => change({ interval: { ...target, cells: [...pair].reverse() } })
  return (
    <section className="confidence-panel" ref={panel} aria-label="Confidence interval">
      {table ? (
        <>
          <ResultTable
            key={JSON.stringify(target)}
            table={table}
            caption={
              <span className="interval-heading">
                {pair
                  ? target.key === 'meanDifference'
                    ? 'Difference in means'
                    : 'Difference in proportions'
                  : 'Confidence interval'}
                <Confidence c={{ confidence }} update={change} />
                {pair && 'CI'}
                {pair && (
                  <IconButton label="Reverse comparison" onClick={reverse}>
                    <LuArrowRightLeft />
                  </IconButton>
                )}
              </span>
            }
            toolbarEnd={close}
            groupCount={table.groupColumns ?? a.strata?.entries.length}
          />
          <p role="status">
            <b>{table.method}</b> · {table.label}
            {comparesColumns(target) && (
              <button className="link" onClick={() => setDesign(null)}>
                Change design
              </button>
            )}
          </p>
        </>
      ) : (
        <>
          <div className="table-toolbar">
            <strong>
              Difference in means · {pair.map((cell) => a.data.columns[cell.variable].name).join(' − ')}
            </strong>
            {close}
          </div>
          <MeanDesign design={target.design} select={setDesign} />
        </>
      )}
    </section>
  )
}

function comparisonHint(a, table, columns, interval) {
  let first = interval?.cells?.[0] ?? interval
  if (interval?.design === 'paired') return 'The comparison below uses only rows with both measurements.'
  if (interval?.cells && comparesColumns(interval))
    return 'Click either mean to remove it from the comparison.'
  for (const row of table.rows) {
    for (let i = 0; i < columns.length; i++) {
      if (!columns[i]) continue
      const target = cellTarget(a, table, i, row)
      if (!target) continue
      first ??= target
      if (!canCompare(a, first, target)) continue
      if (interval?.cells) {
        if (selectionOrder(interval, target)) continue
        return 'Click another value to replace 2, or a selected value to remove it.'
      }
      const noun = target.key === 'mean' ? 'mean' : 'percentage'
      const sameVariable =
        target.key === 'proportion' && a.method === 'counts' ? ' for the same variable' : ''
      return interval
        ? 'Click a second ' + noun + sameVariable + ' for the interval on the difference (1 − 2).'
        : 'Click one ' +
            noun +
            ' for its interval, or two' +
            sameVariable +
            ' for the difference (1 − 2).'
    }
  }
  if (interval?.cells) return 'Click either value to remove it from the comparison.'
  return interval ? null : 'Click an underlined value for a confidence interval.'
}

export function SampleTables({
  a,
  indices,
  full = false,
  update,
  renderDetail,
  individualFirst = false,
}) {
  const { individual, pair } = summarySelection(a)
  const groupCount = a.strata?.entries.length
  // The full report can be explored without editing the worksheet.
  const [local, setLocal] = useState(() => ({ interval: null, confidence: a.c.confidence }))
  const change = update ?? ((diff) => setLocal((state) => ({ ...state, ...diff })))
  const { interval, confidence } = update ? a.c : local
  const tables = useMemo(() => {
    const list = sampleTables(a, indices, full, [])
    if (individualFirst) {
      const order = (t) => (!t.individual ? 2 : t.keys.includes(individual.active) ? 0 : 1)
      list.sort((left, right) => order(left) - order(right))
    }
    return list
  }, [a, indices, full, individualFirst, individual.active])
  if (!tables.length) return <p className="muted">No observations available for these summaries.</p>
  return (
    <div className="sample-tables">
      {tables.map((table) => {
        const active = table.individual ? individual.active : pair?.active
        const activation = (key) =>
          table.individual ? { individual: { keys: individual.keys, active: key } } : { stat: key }
        const selectable =
          update && !full && table.keys.some((key) => key && !twoWayPercentages.has(key))
        const denominator = table.keys.find((key) => twoWayPercentages.has(key))
        const chooseBasis = denominator && update && pair?.keys.length === 1
        const columns = estimateColumns(a, table, interval)
        const current = columns.some((col) => col?.selected) ? interval : null
        const hint = columns.some(Boolean) && comparisonHint(a, table, columns, current)
        function action(i, row) {
          const col = columns[i]
          if (!col) return
          const target = row ? cellTarget(a, table, i, row) : col.single
          if (!target) return
          const order = row && selectionOrder(current, target)
          const title = [
            'Confidence interval for ' + table.headers[i],
            ...(target.focus ?? []),
            a.data.columns[target.variable]?.name,
            !table.displayHeaders && target.group,
            target.outcome,
          ]
            .filter(Boolean)
            .join(' · ')
          return {
            title,
            order: hint && order,
            description: order && hint ? 'Selection ' + order + '. Click to remove.' : hint || undefined,
            selected: row ? !!order : sameEstimate(current, target),
            run: () =>
              change({
                ...(selectable && !target.key.endsWith('Difference') && activation(target.key)),
                ...(target.key === 'proportion' &&
                  target.variable === a.c.y &&
                  a.method === 'explore' && { event: target.outcome }),
                interval: row ? selectEstimate(a, current, target) : target,
              }),
          }
        }
        return (
          <div
            key={chooseBasis ? 'percentages' : table.title + JSON.stringify(table.headers)}
            className="sample-result"
          >
            <ResultTable
              table={table}
              groupCount={groupCount}
              active={active}
              estimateAction={action}
              caption={
                chooseBasis ? (
                  <label className="percentage-basis">
                    Percentages
                    <select
                      aria-label="Percentage denominator"
                      value={denominator}
                      onChange={(e) => update(changePercentage(a, e.target.value))}
                    >
                      {percentageOptions(a).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : undefined
              }
              onActivate={selectable ? (key) => update(activation(key)) : undefined}
            />
            {hint && (
              <p className="estimate-hint" role="status">
                {hint}
              </p>
            )}
            {current && <ConfidencePanel {...{ a, confidence, change }} target={current} />}
            {renderDetail?.(table, active)}
          </div>
        )
      })}
    </div>
  )
}
