import React, { useLayoutEffect, useRef, useState } from 'react'
import {
  LuBarChart3,
  LuChevronDown,
  LuChevronLeft,
  LuChevronRight,
  LuCopy,
  LuFilter,
  LuPencil,
  LuPlus,
  LuTable2,
  LuX,
} from 'react-icons/lu'
import { IconButton, Menu } from './ui.jsx'
import { plotNames } from './workspaceState.js'
import './workspaceTabs.css'

function TabName({ name, kind, finish }) {
  const done = useRef(false)
  function end(value, returnFocus = false) {
    if (done.current) return
    done.current = true
    finish(value?.trim(), returnFocus)
  }
  return (
    <input
      className="tab-name"
      autoFocus
      aria-label={kind + ' name'}
      defaultValue={name}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => end(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape' || e.key === 'Enter') {
          e.preventDefault()
          end(e.key === 'Enter' ? e.target.value : null, true)
        }
      }}
    />
  )
}

function TabStrip({ kind, items, active, dispatch, add, notify }) {
  const datasets = kind === 'Dataset'
  const rail = useRef(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const [editing, setEditing] = useState(null)
  const focusAfter = useRef(false)
  const selected = items.find((item) => item.id === active)
  const rename = () => setEditing(active)
  const close = () => {
    focusAfter.current = true
    dispatch({ type: 'close' + kind })
    notify(datasets ? 'Dataset closed with its plots. Undo to reopen.' : 'Plot closed. Undo to reopen.')
  }
  const options = [
    { label: 'Rename ' + kind.toLowerCase(), icon: <LuPencil />, onClick: rename },
    ...(!datasets && selected?.custom
      ? [{ label: 'Use automatic name', onClick: () => dispatch({ type: 'renamePlot', name: '' }) }]
      : []),
    ...(!datasets
      ? [
          {
            label: 'Duplicate plot',
            icon: <LuCopy />,
            onClick: () => dispatch({ type: 'duplicatePlot' }),
          },
        ]
      : []),
    { label: 'Close ' + kind.toLowerCase(), icon: <LuX />, onClick: close },
  ]

  // Keep the selected tab visible as labels, the divider or the code pane change.
  useLayoutEffect(() => {
    const el = rail.current
    const current = el.querySelector('[data-current]')
    function measure() {
      // Count the space the arrows themselves occupy. Otherwise a shorter
      // name or wider pane can leave the tabs stuck in a scrolling layout.
      const prev = el.previousElementSibling
      const next = el.nextElementSibling
      const available = prev ? next.offsetLeft + next.offsetWidth - prev.offsetLeft : el.clientWidth
      const overflow = el.scrollWidth > available + 1
      const left = overflow && el.scrollLeft > 1
      const right = overflow && el.scrollWidth - el.clientWidth - el.scrollLeft > 1
      setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
    }
    function reveal() {
      if (current) {
        const rect = current.getBoundingClientRect()
        const bounds = el.getBoundingClientRect()
        if (rect.right > bounds.right) el.scrollLeft += rect.right - bounds.right + 2
        else if (rect.left < bounds.left) el.scrollLeft += rect.left - bounds.left - 2
      }
      measure()
    }
    if (focusAfter.current) {
      current?.querySelector('[role="tab"]')?.focus({ preventScroll: true })
      focusAfter.current = false
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(el)
    observer.observe(el.firstElementChild)
    el.addEventListener('scroll', measure)
    reveal()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', measure)
    }
  }, [active, editing, selected?.name, items.length])

  function select(id) {
    if (id !== active) dispatch({ type: 'select' + kind, id })
  }

  function keydown(e, i) {
    if (e.key === 'F2') {
      e.preventDefault()
      rename()
      return
    }
    const offsets = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: items.length - 1 }
    if (!Object.hasOwn(offsets, e.key)) return
    e.preventDefault()
    const target = items[(offsets[e.key] + items.length) % items.length]
    focusAfter.current = target.id !== active
    select(target.id)
  }

  const scroll = (direction) => {
    rail.current.scrollBy({ left: direction * Math.max(60, rail.current.clientWidth * 0.8) })
  }
  return (
    <div className={'workspace-tabs ' + (datasets ? 'dataset-tabs' : 'plot-tabs')}>
      {(edges.left || edges.right) && (
        <IconButton
          label={'Scroll ' + kind.toLowerCase() + ' tabs left'}
          disabled={!edges.left}
          onClick={() => scroll(-1)}
        >
          <LuChevronLeft />
        </IconButton>
      )}
      <div className="tab-rail" ref={rail}>
        <div role="tablist" aria-label={datasets ? 'Datasets' : 'Plots and analyses'}>
          {items.map(({ id, name, filtered }, i) => {
            const current = active === id
            return (
              <div
                className="workspace-tab"
                role="presentation"
                data-current={current || undefined}
                key={id}
              >
                {editing === id && current ? (
                  <TabName
                    {...{ name, kind }}
                    finish={(value, returnFocus) => {
                      focusAfter.current = returnFocus
                      setEditing(null)
                      if (value && value !== name) dispatch({ type: 'rename' + kind, name: value })
                    }}
                  />
                ) : (
                  <button
                    id={kind + '-' + id}
                    role="tab"
                    aria-selected={current}
                    aria-controls={current ? kind + '-panel' : undefined}
                    aria-description={filtered ? 'Filters applied' : undefined}
                    tabIndex={current ? 0 : -1}
                    title={name + (filtered ? ' · Filters applied' : '')}
                    onClick={() => select(id)}
                    onDoubleClick={rename}
                    onKeyDown={(e) => keydown(e, i)}
                  >
                    {datasets ? <LuTable2 /> : filtered ? <LuFilter /> : <LuBarChart3 />}
                    <span>{name}</span>
                  </button>
                )}
                {current && editing !== id && (
                  <Menu
                    className="tab-options"
                    label={kind + ' options'}
                    trigger={<LuChevronDown />}
                    items={options}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>
      {(edges.left || edges.right) && (
        <IconButton
          label={'Scroll ' + kind.toLowerCase() + ' tabs right'}
          disabled={!edges.right}
          onClick={() => scroll(1)}
        >
          <LuChevronRight />
        </IconButton>
      )}
      <button
        type="button"
        className="add-tab"
        onClick={add}
        aria-label={datasets ? 'Import data' : 'New plot'}
        title={datasets ? 'Import data in a new dataset tab' : 'Add a blank plot for this dataset'}
      >
        <LuPlus />
        <span>{datasets ? 'Import data' : 'New plot'}</span>
      </button>
    </div>
  )
}

export function DatasetTabs({ workspace, dispatch, add, notify }) {
  const items = workspace.datasets.map(({ id, data }) => ({ id, name: data.name }))
  return <TabStrip kind="Dataset" active={workspace.datasetId} {...{ items, dispatch, add, notify }} />
}

export function PlotTabs({ dataset, dispatch, notify }) {
  const names = plotNames(dataset)
  const items = dataset.plots.map((plot, i) => ({
    id: plot.id,
    name: names[i],
    custom: !!plot.name,
    filtered: !!plot.filters.length,
  }))
  return (
    <TabStrip
      kind="Plot"
      active={dataset.plotId}
      {...{ items, dispatch, notify }}
      add={() => dispatch({ type: 'newPlot' })}
    />
  )
}
