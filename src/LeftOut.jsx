import React from 'react'
import { LuX } from 'react-icons/lu'
import { IconButton } from './ui.jsx'
import { rowsOut } from './leftOut.js'

/** Switch individual rows out of the current plot's analysis and back in. */
export function LeftOut({ leftOut = [], shown, focusRow, dispatch }) {
  const listed = leftOut.some((p) => p.row === focusRow)
  const visible = new Set(shown)
  const rows = leftOut.filter((p) => visible.has(p.row))
  const offer = focusRow != null && !listed
  if (!offer && !rows.length) return null
  const n = rowsOut(rows).size
  return (
    <div className="left-out" role="group" aria-label="Rows to leave out">
      {rows.length > 0 && <b>Leave out</b>}
      {rows.map(({ row, out }) => (
        <span key={row} className="left-out-row">
          <label>
            <input
              type="checkbox"
              checked={out}
              onChange={(e) => dispatch({ type: 'leaveOut', row, out: e.target.checked })}
            />
            Row {row + 1}
          </label>
          <IconButton
            label={(out ? 'Put back row ' : 'Remove row ') + (row + 1) + (out ? '' : ' from this list')}
            onClick={() => dispatch({ type: 'forgetRows', row })}
          >
            <LuX />
          </IconButton>
        </span>
      ))}
      {offer && (
        <button className="btn" onClick={() => dispatch({ type: 'leaveOut', row: focusRow, out: true })}>
          Leave out row {focusRow + 1}
        </button>
      )}
      {rows.length > 1 && (
        <button className="link" onClick={() => dispatch({ type: 'forgetRows' })}>
          Put all back
        </button>
      )}
      <span role="status">{n > 0 && n + (n === 1 ? ' row' : ' rows') + ' left out of this plot'}</span>
    </div>
  )
}
