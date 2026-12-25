import React, { useLayoutEffect, useRef } from 'react'
import { LuCheck, LuPlus, LuSigma } from 'react-icons/lu'
import { checked } from './statistics.js'

// Keep the proposed interaction opt-in while it is being evaluated.
export const quickStatistics =
  document.documentElement.dataset.stats === 'quick' ||
  new URLSearchParams(window.location.search).get('stats') === 'quick'

const regressionDetails = new Set(['slope', 'intercept', 'rSquared'])

export function QuickStatistics({ target, controls, sections, keys, picked, onToggle, children }) {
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
  }, [picked, keys.join(), target])
  return (
    <section ref={panel} className="card sample-summary quick-stats" aria-label="Statistics">
      <div className="quick-heading">
        <h2>
          <LuSigma /> Statistics for
        </h2>
        <span className="quick-target">{target}</span>
        {controls}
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
