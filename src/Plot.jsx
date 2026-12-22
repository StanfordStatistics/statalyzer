import React, { useLayoutEffect, useMemo, useRef, useState, useImperativeHandle } from 'react'
import Plotly from 'plotly.js-cartesian-dist-min'
import { plotlyFigure, standaloneFigure } from './plotlyFigure.js'
import { plotRecipe } from './plotRecipe.js'
import { summaryLabels } from './plotSummaries.js'
import { escapeText } from './plotlyTheme.js'

// The chip at an occupied edge is the interactive version of its Plotly
// title. Keep the title in the portable figure and substitute the chip here.
function screenLayout(layout, edges) {
  if (edges.x != null) delete layout.xaxis.title
  if (edges.y != null) delete layout.yaxis.title
  if (layout.annotations) {
    layout.annotations = layout.annotations.filter((item) => edges[item.name] == null)
  }
}

function Canvas({ figure, edges, onRow, onEstimate, label }) {
  const element = useRef()
  const actions = useRef()
  actions.current = { onRow, onEstimate }
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const node = element.current
    return () => Plotly.purge(node)
  }, [])
  useLayoutEffect(() => {
    const node = element.current
    let disposed = false
    // Plotly normalizes and mutates inputs. Never let it change the specification
    // used by the next render, code generator or SVG download.
    const { data, layout, config } = structuredClone(figure)
    screenLayout(layout, edges)
    for (const trace of data) {
      if (trace.meta?.estimate)
        trace.hovertemplate = trace.hovertemplate.replace(
          '<extra>',
          '<br>Click for a confidence interval<extra>',
        )
    }
    function click(event) {
      const point = event.points?.[0]
      const estimate = figure.data[point?.curveNumber]?.meta?.estimate
      if (estimate) actions.current.onEstimate(estimate)
      else if (Number.isInteger(point?.customdata)) actions.current.onRow(point.customdata)
    }
    Plotly.react(node, data, layout, config)
      .then(() => {
        if (disposed) return
        setFailed(false)
        node.on('plotly_click', click)
      })
      .catch((error) => {
        if (disposed) return
        console.error(error)
        setFailed(true)
      })
    return () => {
      disposed = true
      node.removeListener?.('plotly_click', click)
    }
  }, [figure, edges])
  return (
    <>
      <div ref={element} className="plotly-canvas" role="img" aria-label={label} />
      {failed && <p className="empty-prompt">Unable to display this plot. Try another scale.</p>}
    </>
  )
}

// Retain the worksheet name when saving the image separately.
function saveImage(figure, a, grid) {
  const copy = structuredClone(figure)
  const { layout, title } = copy
  const captions = [a.data.name, title]
  if (a.groupLabel) captions.push(a.groupLabel)
  for (const [name, page] of [
    ['Columns', grid.cols],
    ['Rows', grid.rows],
  ]) {
    if (page.length < page.total)
      captions.push(
        name + ' ' + (page.start + 1) + '–' + (page.start + page.length) + ' of ' + page.total,
      )
  }
  const caption = captions.join(' · ')
  const lines = Math.max(1, Math.ceil((caption.length * 7) / (layout.width - 20)))
  const size = 12 + 18 * lines
  layout.height += size
  layout.margin.t += size
  const n = Math.max(1, Math.floor((layout.width - 20) / 7))
  const parts = []
  for (let start = 0; start < caption.length; start += n)
    parts.push(escapeText(caption.slice(start, start + n)))
  layout.title = {
    text: parts.join('<br>'),
    x: 0.01,
    xanchor: 'left',
    y: 1 - 6 / layout.height,
    yanchor: 'top',
    font: { size: 12 },
  }
  return Plotly.downloadImage(copy, {
    format: 'svg',
    filename: title,
    width: layout.width,
    height: layout.height,
  })
}

export function Plot({
  a,
  d,
  width,
  height,
  gridState,
  guide,
  focusRow,
  scales,
  onRow,
  onEstimate,
  edges,
  renderLabels,
  dragging,
  plotRef,
  onFigure,
}) {
  const { cols, rows, grid, active, preview } = gridState
  const figure = useMemo(
    () => plotlyFigure({ a, d, width, height, gridState, guide, focusRow, scales }),
    [
      a,
      d,
      width,
      height,
      grid,
      active,
      cols.start,
      cols.length,
      rows.start,
      rows.length,
      preview,
      guide,
      focusRow,
      scales,
    ],
  )
  const portable = useMemo(() => standaloneFigure(figure, d), [figure, d])
  useLayoutEffect(() => {
    // Build the tabular export only for an open panel and a committed plot.
    if (dragging == null && onFigure) {
      onFigure({ figure: portable, recipe: plotRecipe(a, d, gridState, guide) })
    }
  }, [portable, onFigure, dragging])
  useLayoutEffect(() => () => onFigure?.(null), [onFigure])
  useImperativeHandle(plotRef, () => ({ save: () => saveImage(portable, a, gridState) }))
  const { l, r, t, b } = figure.layout.margin
  const label = preview
    ? 'Preview · ' + preview.rows + ' rows × ' + preview.cols + ' columns'
    : (active ? 'Facet grid · ' + rows.length + ' rows × ' + cols.length + ' columns · ' : '') +
      d.type +
      ' of ' +
      [d.yName, d.xName].filter(Boolean).join(' by ') +
      summaryLabels(d)
        .map(([, label]) => '. ' + label)
        .join('')
  return (
    <>
      <Canvas {...{ figure, edges, onRow, onEstimate, label }} />
      {dragging == null && renderLabels({ L: l, R: width - r, T: t, B: height - b })}
    </>
  )
}
