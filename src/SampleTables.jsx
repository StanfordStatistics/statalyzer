import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LuArrowRightLeft, LuX } from 'react-icons/lu'
import { ResultTable } from './AnalysisTable.jsx'
import { Confidence } from './Results.jsx'
import { IconButton } from './ui.jsx'
import { sampleTables, summarySelection } from './summaryTables.js'
import { changePercentage, percentageOptions } from './statistics.js'
import { intervalTable, intervalTarget, sameEstimate, estimateColumns } from './intervals.js'
import { cellPosition, percentageLabel, selectProportion, twoWayPercentages } from './proportions.js'

function ConfidencePanel({ a, target, confidence, change, workspace, proportions }) {
  const table = useMemo(
    () => intervalTable(a, target, confidence, proportions),
    [a, target, confidence, proportions],
  )
  const panel = useRef(null)
  useLayoutEffect(() => {
    if (workspace) panel.current.scrollIntoView({ block: 'nearest' })
  }, [target])
  return (
    <section className="confidence-panel" ref={panel} aria-label="Confidence interval">
      <ResultTable
        key={JSON.stringify(target)}
        table={table}
        caption={
          <span className="interval-heading">
            Confidence interval
            <Confidence c={{ confidence }} update={change} />
          </span>
        }
        toolbarEnd={
          <IconButton label="Close confidence interval" onClick={() => change({ interval: null })}>
            <LuX />
          </IconButton>
        }
        groupCount={a.strata?.entries.length}
      />
      <p>
        <b>{table.method}</b> · {table.measure} · {table.label}
      </p>
    </section>
  )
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
  const [local, setLocal] = useState(() => ({
    interval: full ? null : a.c.interval,
    confidence: a.c.confidence,
    proportions: a.c.proportions,
  }))
  const change = update ?? ((diff) => setLocal((state) => ({ ...state, ...diff })))
  const { interval, confidence, proportions } = update ? a.c : local
  const cells = proportions ?? []
  const tables = useMemo(() => {
    const list = sampleTables(a, indices, full, proportions)
    if (individualFirst) {
      // Keep the current variable's result next to the buttons. Preserve the
      // order of a two-way table and its difference when moving them down.
      const order = (t) => (!t.individual ? 2 : t.keys.includes(individual.active) ? 0 : 1)
      list.sort((left, right) => order(left) - order(right))
    }
    return list
  }, [a, indices, full, proportions, individualFirst, individual.active])
  const result = useRef(null)
  useLayoutEffect(() => {
    if ((update || full) && !interval) result.current?.scrollIntoView({ block: 'nearest' })
  }, [proportions])
  function changeCells(next) {
    change({ proportions: next, interval: null })
  }
  if (!tables.length) return <p className="muted">No observations available for these summaries.</p>
  const controls = tables.map((table) => estimateColumns(a, table, interval))
  const selectedTable = controls.findIndex((columns) => columns.some((col) => col?.selected))
  const hintTable = selectedTable < 0 ? controls.findIndex((columns) => columns.some(Boolean)) : -1
  return (
    <div className="sample-tables">
      {tables.map((table, index) => {
        const active = table.individual ? individual.active : pair?.active
        const activation = (key) =>
          table.individual
            ? { individual: { scope: individual.scope, keys: individual.keys, active: key } }
            : { stat: key }
        const selectable =
          update &&
          !full &&
          !table.comparison &&
          table.keys.some((key) => key && !twoWayPercentages.has(key))
        const denominator = table.keys.find((key) => twoWayPercentages.has(key))
        const chooseBasis = denominator && update && pair?.keys.length === 1
        const percentKey =
          cells.length || a.groups.length > 1 || a.r?.freq?.length > 1 ? denominator : undefined
        const comparing = percentKey && cells[0]?.key === percentKey
        const columns = controls[index]
        function action(i, row) {
          const col = columns[i]
          if (!col) return
          const target = row ? intervalTarget(a, table, i, row) : col.single
          if (!target) return
          const labels = row?.slice(0, a.strata?.columns.length ?? 0) ?? []
          const title = [
            'Confidence interval for ' + (table.comparison ? table.title : table.headers[i]),
            ...labels,
            a.data.columns[target.variable]?.name,
            !table.displayHeaders && target.group,
            target.outcome,
          ]
            .filter(Boolean)
            .join(' · ')
          return {
            title,
            ...(percentKey &&
              row && {
                check: () => changeCells(selectProportion(cells, target)),
                order: cellPosition(cells, target) + 1,
                replace: comparing && cells.length === 2,
                cellName: [percentageLabel(a, target), ...labels].join(' · '),
              }),
            selected: sameEstimate(interval, target),
            run: () =>
              change({
                ...(selectable && !target.key.endsWith('Difference') && activation(target.key)),
                ...(target.key === 'proportion' &&
                  target.variable === a.c.y &&
                  a.method === 'explore' && { event: target.outcome }),
                interval: { ...target, focus: labels },
              }),
          }
        }
        const contrast = action(table.keys.findIndex((k) => k?.endsWith('Difference')))
        return (
          <div
            key={
              table.comparison
                ? 'difference'
                : chooseBasis
                  ? 'percentages'
                  : table.title + JSON.stringify(table.headers)
            }
            ref={table.comparison ? result : undefined}
            className={'sample-result' + (table.comparison ? ' proportion-comparison' : '')}
          >
            <ResultTable
              table={table}
              groupCount={groupCount}
              active={active}
              estimateAction={action}
              caption={
                table.comparison ? (
                  <span className="difference-caption">
                    {table.common || 'Difference in proportions'} · 1 − 2
                    <IconButton
                      label="Reverse comparison"
                      onClick={() => change({ proportions: [...cells].reverse() })}
                    >
                      <LuArrowRightLeft />
                    </IconButton>
                  </span>
                ) : chooseBasis ? (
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
              toolbarEnd={
                table.comparison && (
                  <IconButton label="Clear comparison" onClick={() => changeCells([])}>
                    <LuX />
                  </IconButton>
                )
              }
              onActivate={selectable ? (key) => update(activation(key)) : undefined}
            />
            {percentKey && !(comparing && cells.length === 2) ? (
              <div className="estimate-hint proportion-hint" role="status">
                {comparing ? (
                  <>
                    <span>Choose a second percentage to subtract from the first.</span>
                    <button className="link" onClick={() => changeCells([])}>
                      Clear selection
                    </button>
                  </>
                ) : (
                  <span>
                    Check two percentages to compare them{groupCount ? ' within each group' : ''}. Click
                    a value for a confidence interval.
                  </span>
                )}
              </div>
            ) : (
              index === hintTable &&
              !percentKey &&
              !table.comparison && (
                <p className="estimate-hint">Click an underlined value for a confidence interval.</p>
              )
            )}
            {table.comparison && index !== selectedTable && columns.some(Boolean) && (
              <p className="estimate-hint">
                Click the difference in percentage points for a confidence interval.
              </p>
            )}
            {index === selectedTable && (
              <ConfidencePanel
                {...{ a, confidence, change, proportions }}
                target={interval}
                workspace={!!update || full}
              />
            )}
            {!table.comparison && renderDetail?.(table, active, contrast)}
          </div>
        )
      })}
    </div>
  )
}
