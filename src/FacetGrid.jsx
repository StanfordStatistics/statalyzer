import React, { useMemo, useState } from 'react'
import { LuChevronLeft, LuChevronRight, LuColumns, LuRows, LuGripVertical } from 'react-icons/lu'
import { IconButton } from './ui.jsx'
import { facetPage, partition, placeFacet, facetsOf } from './facets.js'
import { axesOf, hasAxis, mapping, place } from './axes.js'

const axesOnly = { x: 'X axis', y: 'Y axis' }
const targets = { col: 'Column facets', row: 'Row facets', ...axesOnly }

export function Edges({ a, dragging, hover, preview }) {
  const axes = axesOf(a.c)
  return (
    <div className="plot-edges">
      {Object.entries(hasAxis(a.c) ? targets : axesOnly).map(([role, title]) => {
        const axis = role === 'x' || role === 'y'
        let caption = title
        if (hover === role && dragging != null) {
          if (axis) caption += ' · ' + mapping(a.data, place(axes, role, dragging)).plot
          else if (preview) {
            const { count, shown } = preview
            caption =
              (shown < count ? shown + ' of ' : '') +
              count +
              ' ' +
              (role === 'col' ? 'column' : 'row') +
              (count === 1 ? '' : 's')
          }
        }
        return (
          <div
            key={role}
            data-drop-role={role}
            className={'edge edge-' + role + (axis ? ' axis' : '') + (hover === role ? ' active' : '')}
          >
            <span>
              {role === 'col' ? <LuColumns /> : role === 'row' ? <LuRows /> : null}
              {caption}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function EmptyPrompt({ invalid, faceted }) {
  return (
    <div className={'empty-prompt' + (faceted ? ' floating' : '')}>
      {!faceted && (
        <div className="header-sketch" aria-hidden="true">
          <LuGripVertical />
          <b>#</b>
          {[5, 10, 16, 21, 14, 9, 4].map((h, i) => (
            <i key={i} style={{ height: h }} />
          ))}
          <svg width="24" height="24" viewBox="0 0 24 24">
            <path
              d="M3 2L21 11L13 13L11 21Z"
              fill="#6646df"
              stroke="white"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}
      <h2>{invalid ? 'Replace an axis' : 'Drag a column header to an axis'}</h2>
      {!faceted && (
        <p>
          {invalid
            ? 'Choose a column with data to plot.'
            : 'Start with X or Y. Add a second variable to see how they relate.'}
        </p>
      )}
    </div>
  )
}

function Pager({ dimension, page, set }) {
  const { start, total, length, index } = page
  if (length === total) return null
  return (
    <div className="row tight">
      <IconButton label={'Previous ' + dimension} disabled={start === 0} onClick={() => set(index - 1)}>
        <LuChevronLeft />
      </IconButton>
      {dimension === 'columns' ? (length > 1 ? 'Columns' : 'Column') : length > 1 ? 'Rows' : 'Row'}{' '}
      {start + 1}
      {length > 1 ? '–' + (start + length) : ''} of {total}
      <IconButton
        label={'Next ' + dimension}
        disabled={start + length === total}
        onClick={() => set(index + 1)}
      >
        <LuChevronRight />
      </IconButton>
    </div>
  )
}

const single = { rows: [''], cols: [''] }
export function useGrid(a, points, d, dragging, hover, width, height, edges) {
  const [pages, setPages] = useState({})
  const facets = facetsOf(a.c)
  const { col, row } = facets
  const assigned = col >= 0 || row >= 0
  const active = hasAxis(a.c) && assigned && d?.reference == null
  const pending = hasAxis(a.c) && dragging != null && (hover === 'col' || hover === 'row')
  const next = pending ? placeFacet(facets, hover, dragging) : facets
  const grid = useMemo(
    () => (active ? partition(a.data, points, facets) : single),
    [active, a.data, points, col, row],
  )
  // A bound label occupies 32px. Facet levels have a separate 24px strip.
  const margins = {
    left: edges.y != null ? 32 : d?.yName ? 18 : 0,
    bottom: edges.x != null ? 32 : d?.xName ? 19 : 0,
    top: col >= 0 ? 56 : 0,
    right: row >= 0 ? 56 : 0,
  }
  const across = Math.max(1, Math.floor((width - margins.left - margins.right) / 128))
  const down = 3
  const cols = facetPage(grid.cols.length, across, pages.col)
  const rows = facetPage(grid.rows.length, down, pages.row)

  // A tentative assignment needs only a level count. Avoid sorting values or
  // splitting observations until the user drops the header.
  const count = useMemo(() => {
    if (!pending) return 0
    const values = new Set()
    for (const { i } of points) values.add(a.data.rows[i][dragging])
    return Math.max(1, values.size)
  }, [pending, a.data, points, dragging])
  let preview = null
  if (pending) {
    const vertical = hover === 'row'
    const limit = vertical ? down : across
    const space = vertical ? height - 70 : width - 70
    // For dense layouts show the first page, with the total on the edge.
    const shown =
      next[hover] === facets[hover]
        ? (vertical ? rows : cols).length
        : count * (vertical ? 22 : 36) > space
          ? Math.min(count, limit)
          : count
    const other = vertical ? 'col' : 'row'
    const unchanged = next[other] === facets[other]
    const otherCount = unchanged
      ? (vertical ? cols : rows).length
      : next[other] < 0
        ? 1
        : (vertical ? rows : cols).length
    preview = { count, shown, cols: vertical ? otherCount : shown, rows: vertical ? shown : otherCount }
  }
  const pager =
    cols.length < cols.total || rows.length < rows.total ? (
      <div className="facet-pager">
        <Pager dimension="columns" page={cols} set={(col) => setPages({ ...pages, col })} />
        <Pager dimension="rows" page={rows} set={(row) => setPages({ ...pages, row })} />
      </div>
    ) : null
  return { grid, facets, active, preview, next, cols, rows, pager, margins }
}
