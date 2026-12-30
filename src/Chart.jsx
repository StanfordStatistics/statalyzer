import React, { useRef, useState, useLayoutEffect } from 'react'
import { LuChevronDown, LuMaximize2, LuDownload, LuScatterChart, LuBarChart3 } from 'react-icons/lu'
import { DropSlot, IconButton, Menu, Modal } from './ui.jsx'
import { Edges, EmptyPrompt, useGrid } from './FacetGrid.jsx'
import { facetsOf } from './facets.js'
import { channels, encodingError, scalesFor, usesBars } from './encodings.js'
import { hasAxis, plotLabels, visualRoles } from './axes.js'
import { StyleTargets, StyleKeys } from './PointStyles.jsx'
import { Plot } from './Plot.jsx'
import { plotData } from './plotData.js'
import { withLeftOut } from './leftOut.js'
import { selectEstimate } from './intervals.js'
import { summaryLabels } from './plotSummaries.js'
import { color } from './plotlyTheme.js'
export function plotTypes(a) {
  const { method, c, numeric } = a
  if (method === 'regression')
    return c.extras.length
      ? ['Fitted vs. observed', 'Residual plot']
      : ['Scatterplot', 'Residual plot', 'Fitted vs. observed']
  if (['correlation', 'scatter'].includes(method)) return ['Scatterplot']
  if (method === 'pairedT') return ['Differences', 'Paired values', 'Scatterplot']
  if (method === 'twoProp') return ['Relative frequency', 'Bar chart']
  if (['counts', 'chiSquare'].includes(method)) return ['Heatmap', 'Relative frequency', 'Bar chart']
  if (!numeric) return ['Bar chart', 'Relative frequency']
  return c.x >= 0 ? ['Dot plot'] : ['Histogram', 'Dot plot']
}
export function currentPlot(a, types = plotTypes(a)) {
  return types.includes(a.c.plot) ? a.c.plot : types[0]
}
function useSize(ref) {
  const [size, set] = useState([600, 360])
  useLayoutEffect(() => {
    const graph = ref.current
    function measure() {
      const width = graph.clientWidth
      const height = graph.clientHeight
      if (width && height) set((old) => (old[0] === width && old[1] === height ? old : [width, height]))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(graph)
    return () => observer.disconnect()
  }, [])
  return size
}
class ChartGuard extends React.Component {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <>
        <div className="empty-prompt">Rescale the values to display this plot.</div>
        {this.props.fallback}
      </>
    ) : (
      this.props.children
    )
  }
}
export function Blank(props) {
  return (
    <section className={'card blank-plot' + (props.invalid ? ' invalid' : '')}>
      <ChartArea {...props} />
    </section>
  )
}
const roleNames = { x: 'X', y: 'Y', col: 'Columns', row: 'Rows' }

// Center each control on the plotted data, accounting for tick and facet strips.
function EdgeLabels({ data, edges, assign, frame, height }) {
  const { L, R, T, B } = frame
  const centerY = (T + B) / 2
  const maxVertical = 2 * Math.min(centerY, height - centerY) - 2
  return (
    <div className="plot-labels">
      {Object.entries(edges).map(([role, value]) => {
        const vertical = role === 'y' || role === 'row'
        return (
          <div
            key={role}
            className={'edge-label label-' + role}
            style={
              vertical ? { top: centerY, maxWidth: maxVertical } : { left: (L + R) / 2, maxWidth: R - L }
            }
          >
            <DropSlot
              nameOnly
              {...{ data, value }}
              label={roleNames[role]}
              onClear={() => assign(role, -1)}
            />
          </div>
        )
      })}
    </div>
  )
}

function ChartArea({ a, d, indices, invalid, dragging, hover, assign, bindings, ...interactions }) {
  const wrapper = useRef()
  const [w, h] = useSize(wrapper)
  const points = React.useMemo(
    () => (indices ? indices.map((i) => ({ i })) : a.points),
    [a.points, indices],
  )
  const { edges } = bindings ?? plotLabels(a.c, d)
  const layout = useGrid(a, points, d, dragging, hover, w, h, edges)
  const { preview, active, rows, pager, margins } = layout
  // Keep room for the bottom label below three rows on shorter screens.
  const space = d?.marginals || (d?.inline && d.horizontal) ? 56 : 0
  const minHeight =
    d && active
      ? `max(${240 + space}px, ${rows.length} * clamp(135px, 18dvh, 150px) + ${margins.top + margins.bottom + space * rows.length}px)`
      : space
        ? 'clamp(268px, 35dvh, 420px)'
        : undefined
  const renderLabels = React.useCallback(
    (frame) => <EdgeLabels data={a.data} height={h} {...{ edges, assign, frame }} />,
    [a.data, edges, assign, h],
  )
  const fallback =
    hasAxis(a.c) && dragging == null && renderLabels({ L: 32, R: w - 32, T: 32, B: h - 32 })

  return (
    <>
      <div
        className={'graph' + (!d ? ' unassigned' : '')}
        ref={wrapper}
        style={{
          minHeight:
            dragging != null && minHeight ? 'min(' + minHeight + ', var(--available,100vh))' : minHeight,
        }}
      >
        <ChartGuard key={d?.type + a.yName + a.xName + active} fallback={fallback}>
          {d ? (
            <Plot
              {...{ a, d, width: w, height: h, gridState: layout, renderLabels, edges, dragging }}
              {...interactions}
            />
          ) : (
            fallback
          )}
        </ChartGuard>
        {!d && dragging == null && <EmptyPrompt faceted={false} invalid={invalid} />}
        {(!hasAxis(a.c) || dragging != null) && <Edges {...{ a, dragging, hover, preview }} />}
        {dragging != null && hasAxis(a.c) && (
          <StyleTargets {...{ a, dragging, hover }} type={d?.type ?? currentPlot(a)} />
        )}
      </div>
      {pager}
    </>
  )
}
function SummaryKey({ type, label }) {
  return (
    <span className="summary-key">
      <svg
        width="36"
        height="16"
        viewBox="0 0 36 16"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      >
        {type === 'meanSd' ? (
          <>
            <path d="M2 3v10M2 8h32M34 3v10" />
            <path d="M18 2l6 6-6 6-6-6Z" fill="currentColor" stroke="white" />
          </>
        ) : (
          <>
            <path d="M2 4v8M2 8h7M27 8h7M34 4v8M18 2v12" />
            <rect x="9" y="2" width="18" height="12" fill="currentColor" fillOpacity=".18" />
          </>
        )}
      </svg>
      {label}
    </span>
  )
}

function GraphPanel({
  a,
  update,
  onRow,
  onEstimate,
  assign,
  expand,
  dragging,
  hover,
  focusRow,
  guide,
  observationInfo,
  onFigure,
  notify,
  leftOutRows,
}) {
  const { c, data, method } = a
  const plotRef = useRef()
  const { col, row } = facetsOf(c)
  const faceted = col >= 0 || row >= 0
  const types = plotTypes(a)
  const type = currentPlot(a, types)
  const d = React.useMemo(() => withLeftOut(a, plotData(a, type), leftOutRows), [a, type, leftOutRows])
  const summaries = summaryLabels(d)
  const hasSummary = summaries.length > 0
  const scales = d.scales
  const styled = Object.keys(scales).length > 0
  const preview = React.useMemo(() => {
    if (dragging == null || !channels.includes(hover) || encodingError(data, hover, dragging, type))
      return d
    const next = { ...a, c: { ...c, [hover]: dragging } }
    // A bar's color changes its counts. Point previews only need a new scale.
    return usesBars(type) ? plotData(next, type) : { ...d, scales: scalesFor(next, type) }
  }, [a, c, d, data, dragging, hover, type])
  const seriesLegend = d.scatter ? [] : d.legend
  const bindings = React.useMemo(() => plotLabels(c, d), [c, d])
  const inputs = Object.entries(bindings.sources).map(([role, value]) => (
    <DropSlot
      key={role}
      nameOnly
      {...{ data, value }}
      label={roleNames[role]}
      onClear={() => assign(role, -1)}
    />
  ))
  const series = ['regression', 'correlation', 'scatter'].includes(method)
  async function save() {
    try {
      if (!plotRef.current) throw Error('No plot to save')
      await plotRef.current.save()
    } catch {
      notify('Could not save this plot as SVG.')
    }
  }
  return (
    <section className="card chart-card">
      <div className="card-head">
        {types.length === 1 ? (
          <span className="plot-title row">
            <LuScatterChart />
            {type}
          </span>
        ) : (
          <Menu
            className="plot-title"
            label="Chart type"
            trigger={
              <>
                {d.scatter ? <LuScatterChart /> : <LuBarChart3 />}
                {type}
                <LuChevronDown />
              </>
            }
            items={types.map((t) => ({
              label: t,
              selected: type === t,
              onClick: () => update({ plot: t, ...visualRoles(data, c, t) }),
            }))}
          />
        )}
        {expand && !styled && (
          <span className="style-hint">
            {usesBars(type)
              ? 'Drag a categorical column onto the plot for color'
              : 'Drag onto the plot for color, size or shape'}
          </span>
        )}
        {observationInfo}
        <div className="row tight">
          <IconButton label="Download plot as SVG" onClick={save}>
            <LuDownload />
          </IconButton>
          {expand && (
            <IconButton label="Expand plot" onClick={expand}>
              <LuMaximize2 />
            </IconButton>
          )}
        </div>
      </div>
      {(styled || seriesLegend.length > 0) && (
        <div className="legend row">
          <StyleKeys {...{ scales, assign }} />
          {seriesLegend.length > 0 && scales.color && <span className="bar-key">Bar segments</span>}
          {seriesLegend.length > 0 && inputs}
          {seriesLegend.map((s, i) => (
            <span key={i} className="series">
              <i style={{ background: color(i), borderRadius: scales.color ? 2 : undefined }} />
              {s}
            </span>
          ))}
        </div>
      )}
      <ChartArea
        key={col + '-' + row}
        {...{ a, onRow, onEstimate, dragging, hover, focusRow, guide, bindings, assign, plotRef }}
        onFigure={expand ? onFigure : undefined}
        d={preview}
        scales={preview.scales}
      />
      {!seriesLegend.length && inputs.length > 0 && <div className="plot-inputs">Inputs {inputs}</div>}
      {(a.strata || faceted) && (
        <div className="facet-note">
          {a.strata
            ? 'Analysis groups · ' + a.strata.columns.map((i) => data.columns[i].name).join(' × ')
            : 'Quantitative facets share one analysis.'}
        </div>
      )}
      {d.truncated && (
        <small>Showing up to 20 groups and 8 series. Full counts appear in the tables.</small>
      )}
      {a.points.length > 5000 &&
        (d.scatter || d.samples || type === 'Paired values' || (styled && d.cells)) && (
          <small>
            Showing at most 5,000 points{faceted ? ' per panel' : ''}. Statistics use all complete
            observations.
          </small>
        )}
      <div
        className={
          'plot-controls' + (type === 'Scatterplot' && series && !hasSummary ? ' point-controls' : '')
        }
      >
        {d.bins && (
          <label>
            Bins{' '}
            <input
              type="range"
              aria-label="Number of bins"
              value={c.bins || d.bins.length}
              min="2"
              max="60"
              onChange={(e) => update({ bins: +e.target.value })}
            />{' '}
            {d.bins.length}
          </label>
        )}
        {d.reference != null && <span>Dashed line · observed estimate</span>}
        {type === 'Heatmap' && !styled && 'Darker cells contain more observations.'}
        {styled && d.cells && <span>Each symbol represents one observation.</span>}
        {d.histograms && <span>Colors share the same bins.</span>}
        {type === 'Scatterplot' && series && !hasSummary && (
          <span className="point-hint">Click a point to highlight its row.</span>
        )}
        {type === 'Residual plot' && 'Look for a random scatter around zero.'}
        {type === 'Fitted vs. observed' && 'The diagonal marks a perfect prediction.'}
        {type === 'Scatterplot' && !series && 'Each point represents one pair.'}
        {type === 'Paired values' && 'Each line connects one matched pair.'}
        {summaries.map(([key, label]) => (
          <SummaryKey key={key} type={key} label={label} />
        ))}
        {d.samples &&
          !hasSummary &&
          (guide === 'median'
            ? 'Dashed lines mark medians.'
            : guide === 'mean'
              ? 'Dashed lines mark means.'
              : 'Each dot represents one observation.')}
        {d.marks.length > 0 &&
          (type === 'Bar chart'
            ? 'Bar lengths show observed counts.'
            : d.barGroups
              ? 'Percentages are calculated within each color' + (faceted ? ' in each panel.' : '.')
              : a.groups.length
                ? 'Percentages use the total within each group.'
                : faceted
                  ? 'Percentages use complete rows within each panel.'
                  : 'Percentages use all complete rows.')}
      </div>
    </section>
  )
}
export function Chart(props) {
  const [expanded, set] = useState(false)
  function showInterval(interval) {
    set(false)
    const { individual } = props.a.c
    const focus =
      interval.individual && individual
        ? { individual: { ...individual, active: 'mean' } }
        : { stat: 'mean' }
    props.update({ ...focus, interval: selectEstimate(props.a, props.a.c.interval, interval) })
  }
  return (
    <>
      <GraphPanel {...props} onEstimate={showInterval} expand={() => set(true)} />
      {expanded && (
        <Modal title="Plot" className="expanded" onClose={() => set(false)}>
          <GraphPanel {...props} onEstimate={showInterval} />
        </Modal>
      )}
    </>
  )
}
