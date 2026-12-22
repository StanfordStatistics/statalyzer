import React, { useLayoutEffect, useRef } from 'react'
import { LuCheck, LuChevronDown, LuPlus, LuSigma } from 'react-icons/lu'
import { checked } from './statistics.js'

// Keep the proposed interaction opt-in while it is being evaluated.
export const quickStatistics =
  document.documentElement.dataset.stats === 'quick' ||
  new URLSearchParams(window.location.search).get('stats') === 'quick'

function Target({ a, pair, individual, showPair, switchTo, changeScope }) {
  const { x, y } = a.c
  const plotted = [x, y].filter((i) => i >= 0)
  const target = showPair ? 'pair' : individual.scope
  const separator = { scatter: ' vs. ', counts: ' and ', grouped: ' by ' }
  const relation = pair && a.yName + separator[a.method] + a.xName
  function select(event) {
    const value = event.target.value
    switchTo(value === 'pair')
    if (value === 'pair') return
    const scope = value === 'all' || value === 'axes' ? value : Number(value)
    if (scope !== individual.scope) changeScope(scope)
  }
  return (
    <label className="quick-target">
      <select aria-label="Summarize" value={target} onChange={select}>
        {pair && <option value="pair">{relation}</option>}
        {plotted.map((i) => (
          <option key={i} value={x < 0 ? 'axes' : i}>
            {a.data.columns[i].name}
          </option>
        ))}
        {x >= 0 && <option value="axes">Both plotted variables separately</option>}
        <option value="all">All variables</option>
        <optgroup label={plotted.length ? 'Other variables' : 'Individual variables'}>
          {a.data.columns.map(
            ({ name }, i) =>
              !plotted.includes(i) && (
                <option key={i} value={i}>
                  {name}
                </option>
              ),
          )}
        </optgroup>
      </select>
      <LuChevronDown />
    </label>
  )
}

const regressionDetails = new Set(['slope', 'intercept', 'rSquared'])

export function QuickStatistics({ controls, sections, keys, picked, onToggle, children }) {
  const panel = useRef(null)
  const options = sections.flatMap(([, items]) => items)
  const showDetails = keys.some((key) => key === 'line' || regressionDetails.has(key))
  const button = ([id, label]) => {
    const on = checked(keys, id)
    return (
      <button key={id} type="button" title={label} aria-pressed={on} onClick={() => onToggle(id)}>
        {on ? <LuCheck /> : <LuPlus />}
        {id === 'meanSd' ? 'Mean & SD' : label}
      </button>
    )
  }
  useLayoutEffect(() => {
    if (!picked) return
    // Bring the first rows into view while keeping the actions above them.
    const table = panel.current.querySelector('.sample-result .table-window')
    const pane = panel.current.closest('main')
    if (!table || !pane) return
    const rows = Math.min(155, table.offsetHeight)
    const extra = table.getBoundingClientRect().top + rows + 12 - pane.getBoundingClientRect().bottom
    const room = panel.current.getBoundingClientRect().top - pane.getBoundingClientRect().top
    if (extra > 0 && room > 0) pane.scrollTop += Math.min(extra, room)
  }, [picked, keys.join(), controls.showPair, controls.individual.scope])
  return (
    <section ref={panel} className="card sample-summary quick-stats" aria-label="Statistics">
      <div className="quick-heading">
        <h2>
          <LuSigma /> Statistics for
        </h2>
        <Target {...controls} />
        {picked && (
          <button className="link" onClick={() => onToggle()}>
            Clear all
          </button>
        )}
      </div>
      <div className="quick-actions" role="group" aria-label="Choose statistics">
        {options.filter(([id]) => !regressionDetails.has(id)).map(button)}
      </div>
      {showDetails && (
        <div className="quick-actions details" role="group" aria-label="Regression details">
          {options.filter(([id]) => regressionDetails.has(id)).map(button)}
        </div>
      )}
      {picked && <div className="selected-statistics">{children(false)}</div>}
    </section>
  )
}
