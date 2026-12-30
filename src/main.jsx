import React, { useState, useMemo, useEffect, useRef, useReducer } from 'react'
import { createRoot } from 'react-dom/client'
import { LuUndo2, LuRedo2, LuHelpCircle, LuX, LuCalculator } from 'react-icons/lu'
import { Modal, IconButton } from './ui.jsx'
import { Workspace, Filters } from './Workspace.jsx'
import { ImportDialog } from './DataView.jsx'
import { Probability } from './Probability.jsx'
import { quickStatistics } from './QuickStatistics.jsx'
import { parseCSV } from './data.js'
import { launchRequest, loadLaunch } from './launch.js'
import { analyzeWorkspace, filterIndices } from './analysis.js'
import { rowsOut, withoutRows } from './leftOut.js'
import penguins from './penguins.csv?raw'
import { currentDataset, currentAnalysis, initialWorkspace, workspaceReducer } from './workspaceState.js'
import { DatasetTabs } from './WorkspaceTabs.jsx'
import './styles.css'
import './workspace.css'

// Keep the CSV in the offline bundle, but only parse it when someone chooses it.
function loadPenguins() {
  const sample = parseCSV(penguins, 'Palmer Penguins')
  sample.sample = true
  const names = [
    'Species',
    'Island',
    'Bill length (mm)',
    'Bill depth (mm)',
    'Flipper length (mm)',
    'Body mass (g)',
    'Sex',
    'Year',
  ]
  sample.columns.forEach((col, i) => (col.name = names[i]))
  return sample
}

const launch = launchRequest(window.location)

function Launching({ cancel }) {
  return (
    <main className="empty-workspace">
      <section className="card">
        <h1>Opening dataset</h1>
        <div className="ds-form">
          <p role="status">Reading {launch.name || 'the data'} from the link…</p>
          <footer>
            <button type="button" className="btn" onClick={cancel}>
              Cancel
            </button>
          </footer>
        </div>
      </section>
    </main>
  )
}

function Header({ open, history, dispatch, notify }) {
  return (
    <header className="top">
      <div className="brand">
        <img src="./mark.svg" alt="" />
        Statalyzer
      </div>
      {history.now.datasets.length > 0 && (
        <DatasetTabs workspace={history.now} {...{ dispatch, notify }} add={() => open('import')} />
      )}
      <div className="top-actions">
        <IconButton
          label="Undo"
          disabled={!history.past.length}
          onClick={() => dispatch({ type: 'undo' })}
        >
          <LuUndo2 />
        </IconButton>
        <IconButton
          label="Redo"
          disabled={!history.future.length}
          onClick={() => dispatch({ type: 'redo' })}
        >
          <LuRedo2 />
        </IconButton>
        <i />
        <IconButton label="Probability calculator" onClick={() => open('probability')}>
          <LuCalculator />
        </IconButton>
        <IconButton label="Help" onClick={() => open('help')}>
          <LuHelpCircle />
        </IconButton>
      </div>
    </header>
  )
}

function Help({ close }) {
  return (
    <Modal className="help" title="Working with Statalyzer" onClose={close}>
      <h3>Datasets and plots</h3>
      <p>
        Open a file, paste data, link a public Google Sheet, or choose <b>Palmer Penguins</b> to try the
        sample.
        <b> Import data</b> opens another dataset at the top. <b>New plot</b> adds a blank plot to the
        current dataset. Edits to the table apply to every plot for that dataset. Each plot keeps its own
        filters, statistics and intervals.
      </p>
      <p>
        Use the arrow on the active tab to rename or close it. Choose <b>Duplicate plot</b> to try a
        variation with the same settings. Double-click a tab or press F2 to rename it. Use the left and
        right arrow keys to switch tabs. <b>Undo</b> can reopen a closed tab.
      </p>
      <h3>Start with a plot</h3>
      <p>
        Drag a header to the bottom for X or the left for Y. Once you have an axis, drag another header
        to the top for column facets or to the right for row facets. Gray panels preview the layout.
      </p>
      <h3>Color and point styles</h3>
      <p>
        On a histogram or bar chart, drag a categorical column to <b>Color</b>. Histograms overlap using
        the same bins. Bar charts show groups side by side. On a point plot, <b>Color</b> accepts any
        column, <b>Size</b> uses numbers and <b>Shape</b> uses categories.
      </p>
      <p>
        Panels share scales. Categorical facets, color and shape split the analysis into one group for
        each observed combination. Quantitative mappings and size only affect the display. Click × beside
        a variable name to remove it. Clearing the last axis clears all mappings.
      </p>
      <p>
        For a keyboard drag, focus a header and press Space. Use the arrow keys to choose an edge, C for
        color, S for size, H for shape or P for a predictor when available. Press Enter to drop or Escape
        to cancel.
      </p>
      <h3>Reproduce the plot</h3>
      <p>
        Choose <b>Code</b> and select Python or R. Download <b>plot-data.csv</b> and run the short script
        in the same folder. R draws a static version with ggplot2, so the styling may differ. Python uses
        pandas and Plotly Express. In Python, choose <b>Exact code</b> to include the plotted values,
        custom marks and statistical guides in one script. Check the data before sharing.
      </p>
      <h3>Edit a column</h3>
      <p>
        Click the type icon to switch between quantitative and categorical. Every nonblank value must be
        numeric to switch to quantitative. Click a name to rename it. Use the arrow to sort. Click a
        plotted point to find its row, or select a cell to highlight the observation.
      </p>
      <p>
        Long decimals are rounded in the table for display only. Hover over a cell to see its full value.
        Calculations and exports use the full values.
      </p>
      <h3>Use the calculator</h3>
      <p>
        Open <b>Calculator</b> below the table and enter an expression such as{' '}
        <code>mean(bill_length_mm)</code>. It uses the rows that pass the current plot’s filters and saves
        nothing. An expression with a value for each row shows the first five.
      </p>
      <p>
        Summaries such as <code>mean</code>, <code>sum</code> and <code>count</code> always use only the
        nonmissing values. <code>count(bill_length_mm)</code> is the number of nonmissing bill lengths,
        which can be less than the number of rows.
      </p>
      <p>
        Filters belong to the plot, so the table and the calculator change when you switch plots. The label
        above the table names the plot, and a filter icon marks each filtered column.
      </p>
      <p>
        To save a column, choose <b>Add variable → Formula</b> from the + menu. It uses and fills every
        row, even with filters on. If the formula has a summary such as <code>mean</code> or{' '}
        <code>max</code>, you can check <b>Apply the filters</b> instead. For example, with a filter for
        Adelie, <code>bill_length_mm - mean(bill_length_mm)</code> then uses the Adelie mean, and the other
        species stay blank even after you remove the filter. Formulas without a summary, such as{' '}
        <code>log(body_mass_g)</code>, give the same values either way.
      </p>
      <h3>Choose sample statistics</h3>
      <p>
        Drag a column to an axis to see statistics for that plot.{' '}
        {quickStatistics ? (
          <>Below the plot, click a statistic to add it, then click it again to remove it. </>
        ) : (
          <>
            Open <b>Statistics</b> below the plot. Check the quantities you want and choose <b>Done</b>
            .{' '}
          </>
        )}
        Each variable uses its own nonmissing values. For a categorical variable, choose{' '}
        <b>Proportion (%)</b> to see the percentage in each category. Use <b>Clear all</b> to remove your
        selections.
      </p>
      <p>
        For a quantitative variable,{' '}
        <b>{quickStatistics ? 'Mean & SD' : 'Mean and standard deviation'}</b> adds a marker at the mean
        with a bar extending one sample standard deviation in each direction. A single observation has no
        sample SD. <b>Five-number summary</b> adds a box from the first to the third quartile, with a
        line at the median and whiskers at the minimum and maximum. You can select both.
      </p>
      <h3>Explore a relationship</h3>
      <p>
        Drag a variable to each axis. Switch between <b>Individual variables</b> and <b>Relationship</b>
        to summarize the two plotted variables separately or together. You can keep both results in view.{' '}
        Relationship measures use rows with both values.
      </p>
      <p>
        <b>Two categorical variables.</b> With Species on X and Island on Y, choose <b>Proportion (%)</b>
        . Use <b>Within Species</b> to see where each species lives, <b>Within Island</b> to see which
        species live on each island, or <b>All pairs</b> for percentages of the entire table.
      </p>
      <p>
        Click two percentages in the same table. The second click gives the difference in percentage
        points and its confidence interval. Changing the denominator clears the comparison.
      </p>
      <p>
        <b>One variable of each type.</b> Plot Body mass by Species and choose the mean and standard
        deviation. Click two means to compare them. For a descriptive comparison of medians, choose the
        five-number summary and <b>Compare medians</b>.
      </p>
      <p>
        <b>Two quantitative variables.</b> Choose <b>Correlation (r)</b> for linear association or{' '}
        <b>Regression line</b> to draw the fitted line and see its equation. For comparable measurements,
        choose <b>Mean difference</b>, click the two means and specify whether rows are matched pairs or
        the columns are independent samples.
      </p>
      <h3>Work with results</h3>
      <p>
        Categorical facets, colors and shapes split summaries by each observed combination.
        <b> Download CSV</b> saves every row of that table, including groups on other plot pages.
      </p>
      <h3>Make a confidence interval</h3>
      <p>
        Click an underlined mean or percentage for its confidence interval. Click a second value of the
        same kind for the interval on the difference, <b>1 − 2</b>. You can also click mean markers on
        the plot. Use the arrows to reverse the order, click a third value to replace the second, or
        click a selected value to remove it. Click <b>95%</b> to change the confidence level. The bars on
        the plot still show one standard deviation on either side of the mean.
      </p>
      <p>
        Two values from the same panel or color group repeat the comparison in each group. Two values
        from different groups compare those specific groups.
      </p>
      <p>
        Mean intervals use the sample standard deviation. Separate groups use Welch’s method. For matched
        pairs, each row contributes one difference. Single proportions use Wilson intervals. For a
        difference, the app accounts for whether both percentages use the same observations. A value of
        0% or 100% triggers conservative binomial bounds. Check that observations or matched pairs are
        independent and that small samples have no extreme outliers. The confidence level applies to each
        interval separately.
      </p>
      <h3>Leave out a point</h3>
      <p>
        Click a point, or a row of the table, then click <b>Leave out</b> under the plot. The line,
        statistics and calculator are recomputed without it. The point stays on the plot as a hollow
        circle, and a dotted line shows the fit with every point. Use its checkbox to switch it off and on,
        and add as many rows as you like. This affects only the current plot and never changes the data.
      </p>
      <h3>Data and privacy</h3>
      <p>
        Files are analyzed on this device. A Sheets import requests a public CSV directly from Google. A
        link that opens a dataset requests the file directly from the site that hosts it.
        Datasets and plots stay in this page until you refresh or close it. Download your data and
        results to keep a copy.
      </p>
      <p className="muted">
        Sample data from{' '}
        <a href="https://allisonhorst.github.io/palmerpenguins/" target="_blank" rel="noreferrer">
          palmerpenguins
        </a>{' '}
        by Horst, Hill and Gorman. Data collected by Kristen Gorman and Palmer Station LTER. CC0.
      </p>
      <button className="btn primary" onClick={close}>
        Got it
      </button>
    </Modal>
  )
}

function App() {
  const [history, send] = useReducer(workspaceReducer, undefined, initialWorkspace)
  const dataset = currentDataset(history.now)
  const plot = currentAnalysis(dataset)
  const data = dataset?.data
  const { c, filters, leftOut } = plot ?? {}
  const [dialog, open] = useState('')
  const [file, setFile] = useState(null)
  const [message, setMessage] = useState('')
  const [launching, setLaunching] = useState(Boolean(launch))
  const [launchError, setLaunchError] = useState('')
  const launchController = useRef(null)
  const timer = useRef()
  const slide = useRef(null)
  // The worksheet shows every row that passes the filters. The analysis also
  // skips the rows left out of this plot.
  const shown = useMemo(() => data && filterIndices(data, filters), [data, filters])
  const indices = useMemo(() => shown && withoutRows(shown, rowsOut(leftOut)), [shown, leftOut])
  const a = useMemo(() => data && analyzeWorkspace(data, c, indices), [data, c, indices])
  const dispatch = (action) => {
    if (action.type === 'undo' || action.type === 'redo') setMessage('')
    send({ ...action, gesture: slide.current })
  }
  const notify = (text) => {
    setMessage(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(''), 3500)
  }
  const close = () => {
    open('')
    setFile(null)
  }
  const cancelLaunch = () => {
    launchController.current?.abort()
    setLaunching(false)
  }
  // Open the dataset named in the page address once, on arrival.
  useEffect(() => {
    if (!launch) return
    const controller = new AbortController()
    const { signal } = controller
    launchController.current = controller
    loadLaunch(launch, { signal, loadPenguins })
      .then(
        (data) => !signal.aborted && send({ type: 'import', data }),
        (error) => !signal.aborted && setLaunchError(error.message),
      )
      .finally(() => !signal.aborted && setLaunching(false))
    return () => controller.abort()
  }, [])
  // Keep one undo entry per slider drag.
  useEffect(() => {
    const start = (e) => {
      slide.current = e.target.matches('input[type="range"]') ? {} : null
    }
    const end = () => {
      slide.current = null
    }
    window.addEventListener('pointerdown', start, true)
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
    return () => {
      window.removeEventListener('pointerdown', start, true)
      window.removeEventListener('pointerup', end, true)
      window.removeEventListener('pointercancel', end, true)
    }
  }, [])
  useEffect(() => {
    function key(e) {
      if (
        e.target.closest('input,textarea,select,dialog') ||
        !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== 'z'
      )
        return
      e.preventDefault()
      setMessage('')
      send({ type: e.shiftKey ? 'redo' : 'undo' })
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  function onFilter(filters) {
    dispatch({ type: 'filter', filters })
    close()
  }
  const importProps = {
    file,
    loadPenguins,
    onImport(data) {
      setLaunchError('')
      dispatch({ type: 'import', data })
      close()
    },
    onClose: close,
  }
  function edit(next, removed) {
    if (removed == null) {
      const index = data.columns.findIndex((col, i) => col.type !== next.columns[i].type)
      if (index >= 0 && dataset.plots.some((view) => view.filters.some((f) => f.index === index))) {
        notify('Cleared filters on ' + next.columns[index].name + '.')
      }
    }
    dispatch({ type: 'edit', data: next, removed })
  }
  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        e.preventDefault()
        if (e.dataTransfer.files.length) {
          cancelLaunch()
          setFile(e.dataTransfer.files[0])
          if (dataset) open('import')
        }
      }}
    >
      <Header {...{ open, history, dispatch, notify }} />
      <div
        className="page"
        role={dataset ? 'tabpanel' : undefined}
        id="Dataset-panel"
        aria-labelledby={dataset ? 'Dataset-' + dataset.id : undefined}
      >
        {dataset ? (
          <Workspace
            key={dataset.id}
            onChange={edit}
            {...{ a, indices, shown, leftOut, filters, notify, dataset, dispatch, onFilter, open }}
            replace={(c) => dispatch({ type: 'replace', c })}
            update={(diff) => dispatch({ type: 'update', diff })}
          />
        ) : launching ? (
          <Launching cancel={cancelLaunch} />
        ) : (
          <ImportDialog {...importProps} initialError={launchError} inline />
        )}
      </div>
      {dataset && dialog === 'import' && <ImportDialog {...importProps} />}
      {dialog === 'filters' && (
        <Filters data={data} initial={filters} onClose={close} apply={onFilter} />
      )}
      {dialog === 'help' && <Help close={close} />}
      {dialog === 'probability' && <Probability onClose={close} />}
      {message && (
        <div role="status" className="toast">
          {message}
          <button aria-label="Dismiss" onClick={() => setMessage('')}>
            <LuX />
          </button>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
