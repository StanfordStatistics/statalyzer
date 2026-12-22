import React, { useLayoutEffect, useRef, useState } from 'react'
import {
  LuChevronRight,
  LuChevronDown,
  LuLineChart,
  LuCheck,
  LuTable2,
  LuArrowRightLeft,
  LuSigma,
  LuX,
} from 'react-icons/lu'
import { Menu, IconButton } from './ui.jsx'
import { QuickStatistics, quickStatistics } from './QuickStatistics.jsx'
import { SampleTables } from './SampleTables.jsx'
import { individualSelection } from './summaryTables.js'
import {
  checked,
  selectedEvent,
  twoWayPercentages,
  toggleMeasures,
  toggleStatistic,
} from './statistics.js'
import { fmt, short, unit } from './analysis.js'
import { groupRows } from './sample.js'
import './summary.css'

const withUnit = (v, name) => fmt(v) + (unit(name) ? ' ' + unit(name) : '')
// The checklist expands in the analysis area so it never covers the graph.
function StatisticsMenu({
  sections,
  keys,
  onToggle,
  onFull,
  children,
  controls,
  picked = keys.length > 0,
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const menu = useRef(null)
  const panel = useRef(null)
  const finish = () => {
    setOpen(false)
    trigger.current.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    if (open) {
      // A long table may have scrolled the top of the chart out of view.
      panel.current
        .closest('.panels')
        ?.querySelector('.chart-card')
        ?.scrollIntoView({ block: 'nearest' })
      menu.current.scrollIntoView({ block: 'nearest' })
    } else if (trigger.current === document.activeElement) {
      panel.current.scrollIntoView({ block: 'nearest' })
      const chart = panel.current.closest('.panels')?.querySelector('.chart-card')
      if (chart && chart.clientHeight < chart.closest('main').clientHeight - 100)
        chart.scrollIntoView({ block: 'nearest' })
    }
  }, [open, sections.length])
  return (
    <section
      ref={panel}
      className="card sample-summary"
      aria-label="Statistics"
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          e.preventDefault()
          finish()
        }
      }}
    >
      <div className="card-head">
        <button
          ref={trigger}
          className="stats-toggle"
          aria-expanded={open}
          aria-controls={open ? 'stat-options' : undefined}
          onClick={() => (open ? finish() : setOpen(true))}
        >
          <LuSigma /> Statistics <LuChevronDown />
        </button>
        <div className="row">
          {open && (
            <button className="link" disabled={!picked} onClick={() => onToggle()}>
              Clear all
            </button>
          )}
          {onFull && !open && (
            <button className="link" onClick={onFull}>
              <LuTable2 /> Full table
            </button>
          )}
          {open ? (
            <button className="btn primary" onClick={finish}>
              Done
            </button>
          ) : (
            picked &&
            onFull && (
              <IconButton
                label="Clear all statistics"
                onClick={() => {
                  trigger.current.focus({ preventScroll: true })
                  onToggle()
                }}
              >
                <LuX />
              </IconButton>
            )
          )}
        </div>
      </div>
      {open && (
        <div
          id="stat-options"
          ref={menu}
          className="stat-picker"
          role="group"
          aria-label="Choose statistics"
        >
          {controls}
          <div className={'stat-sections' + (sections.length >= 3 ? ' multi' : '')}>
            {sections.map(([section, options]) => (
              <div
                key={section}
                className={'stat-options' + (options[0]?.[0] === 'meanSd' ? ' quantitative' : '')}
                role="group"
                aria-label={section}
              >
                <span>{section}</span>
                {options.map(([id, label]) => (
                  <button
                    key={id}
                    role="checkbox"
                    aria-checked={checked(keys, id)}
                    onClick={() => onToggle(id)}
                  >
                    <i>{checked(keys, id) && <LuCheck />}</i>
                    {label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
      {children && (
        <div className="selected-statistics">
          {typeof children === 'function' ? children(open) : children}
        </div>
      )}
    </section>
  )
}

export function ModelStatistics({ a, update }) {
  const { c } = a
  const keys = c.line ? (c.band ? ['line', 'band'] : ['line']) : []
  const options = [
    ['line', 'Regression line'],
    ['band', fmt(c.confidence * 100) + '% confidence band'],
  ]
  function toggle(id) {
    if (id === 'band') update({ line: true, band: !c.band })
    else update({ line: id === 'line' && !c.line, band: false })
  }
  return <StatisticsMenu sections={[['Fitted model', options]]} keys={keys} onToggle={toggle} />
}

function Comparison({ a, update }) {
  const { design } = a.c
  const paired = design === 'paired'
  const comparison = paired || design === 'independent'
  const setDesign = (design) => update({ design })
  return (
    <div className="comparison-design">
      <b>How are these measurements related?</b>
      <p>Compare means only for quantities with the same units and meaning.</p>
      <div className="study-options">
        <button aria-pressed={paired} onClick={() => setDesign('paired')}>
          <b>Matched pairs</b>
          <span>One pair per row. Use complete pairs.</span>
        </button>
        <button aria-pressed={design === 'independent'} onClick={() => setDesign('independent')}>
          <b>Independent samples</b>
          <span>Separate groups. Use all available cells.</span>
        </button>
      </div>
      {comparison && (
        <div className="stat-detail">
          <p>
            Difference in means · {short(a.yName)} − {short(a.xName)}
          </p>
        </div>
      )}
    </div>
  )
}
function Outcome({ a, update, event }) {
  return (
    <Menu
      className="var-slot compact"
      label="Selected outcome"
      trigger={
        <>
          {event}
          <LuChevronDown />
        </>
      }
      items={a.r.freq.map(([name]) => ({
        label: name,
        selected: event === name,
        onClick: () => update({ event: name }),
      }))}
    />
  )
}
function GroupStatistics({ a, update, selected, contrast }) {
  const { c, groups } = a
  const { keys, labels } = selected
  const options = ['mean', 'median'].filter((key) => keys.includes(key))
  const stat = options.includes(c.compare) ? c.compare : null
  if (!options.length) return null
  const rows = groupRows(a, stat)
  const pair = c.summaryPair ?? (groups.length === 2 ? groups : [null, null])
  const compared = pair.map((g) => rows.find((row) => row.name === g))
  const valid = compared.every(Boolean) && pair[0] !== pair[1]
  const difference = !a.strata && stat && valid ? compared[0].value - compared[1].value : null
  const metric = labels.get(stat)
  const result = !valid
    ? 'Choose two groups to compare'
    : a.strata
      ? metric + ' difference in each group'
      : metric + ' difference · ' + withUnit(difference, a.yName)
  function setGroup(i, name) {
    const next = [...pair]
    next[i] = name
    update({ summaryPair: next })
  }
  return (
    <>
      {stat && rows.length >= 2 && (
        <div className="stat-detail group-detail">
          <div>
            <div className="contrast-order">
              {pair.map((name, i) => (
                <React.Fragment key={i}>
                  {i === 1 && ' − '}
                  {groups.length > 2 || (c.summaryPair && !valid) ? (
                    <select
                      className="field"
                      aria-label={i ? 'Second group' : 'First group'}
                      value={compared[i]?.name ?? ''}
                      onChange={(e) => setGroup(i, e.target.value)}
                    >
                      <option value="" disabled>
                        Group {i + 1}
                      </option>
                      {groups.map((g) => (
                        <option disabled={g === pair[1 - i]} key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>{name}</span>
                  )}
                </React.Fragment>
              ))}
              {valid && (
                <IconButton
                  label="Reverse comparison"
                  onClick={() => update({ summaryPair: [...pair].reverse() })}
                >
                  <LuArrowRightLeft />
                </IconButton>
              )}
            </div>
            {valid && contrast ? (
              <button
                className="estimate-link contrast-value"
                title={contrast.title}
                aria-pressed={contrast.selected}
                onClick={contrast.run}
              >
                {result}
              </button>
            ) : (
              <b>{result}</b>
            )}
          </div>
        </div>
      )}
      {rows.length < 2 && <p>Choose a variable with two or more groups to compare them.</p>}
      {rows.length >= 2 && (
        <div className="stat-alternates">
          {options.map((id) => (
            <button
              key={id}
              className="link"
              onClick={() =>
                update({
                  compare: stat === id ? null : id,
                  stat: id,
                  ...(c.interval?.key.endsWith('Difference') && { interval: null }),
                })
              }
            >
              {stat === id ? 'Hide comparison' : 'Compare ' + labels.get(id).toLowerCase() + 's'}{' '}
              <LuChevronRight />
            </button>
          ))}
        </div>
      )}
    </>
  )
}
function Variables({ a, selected, change }) {
  const { scope } = selected
  const single = a.c.x < 0 && a.c.y >= 0
  return (
    <label className="variable-scope">
      Summarize
      <select
        className="field"
        aria-label="Variables to summarize"
        value={scope}
        onChange={(e) => {
          const value = e.target.value
          change(value === 'axes' || value === 'all' ? value : Number(value))
        }}
      >
        <option value="all">All variables</option>
        {a.c.y >= 0 && <option value="axes">{single ? a.yName : 'Both plotted variables'}</option>}
        {a.data.columns.map(({ name }, i) =>
          single && a.c.y === i ? null : (
            <option key={i} value={i}>
              {name}
            </option>
          ),
        )}
      </select>
    </label>
  )
}

function PickerControls({ a, pair, individual, showPair, switchTo, changeScope }) {
  return (
    <div className="summary-controls">
      {pair && (
        <div className="summary-switch" role="group" aria-label="What to summarize">
          <button aria-pressed={!showPair} onClick={() => switchTo(false)}>
            Individual variables
          </button>
          <button aria-pressed={showPair} onClick={() => switchTo(true)}>
            Relationship
          </button>
        </div>
      )}
      {!showPair && <Variables a={a} selected={individual} change={changeScope} />}
      <p>
        {!showPair
          ? 'Each variable uses its own nonmissing values.'
          : a.method === 'grouped'
            ? 'Compare ' + a.yName + ' across categories of ' + a.xName + '.'
            : a.method === 'counts'
              ? 'Columns show ' + a.xName + '. Rows show ' + a.yName + '.'
              : 'Summarize the relationship using rows with both measurements.'}
      </p>
    </div>
  )
}

function Description({ a, stat, table }) {
  const x = short(a.xName),
    y = short(a.yName)
  const text = {
    mean: checked(table.keys, 'meanSd')
      ? 'The mean describes the center. The sample standard deviation measures spread around it.'
      : 'The mean is the sum of the values divided by the number of observations.',
    median: checked(table.keys, 'fiveNumber')
      ? 'The five-number summary gives the minimum, first quartile, median, third quartile and maximum.'
      : 'Half the observations are at or below the median and half are at or above it.',
    sd: 'Standard deviation measures how far observations typically fall from the mean.',
    min: 'The smallest observed value.',
    max: 'The largest observed value.',
    q1: 'The first quartile is the 25th percentile.',
    q3: 'The third quartile is the 75th percentile.',
    correlation:
      'Pearson’s r describes the direction and strength of a linear relationship, from −1 to 1.',
    rSquared: 'R² is the fraction of variation in ' + y + ' accounted for by the fitted line.',
    line: 'The least-squares line predicts ' + y + ' (ŷ) from ' + x + ' (x).',
    slope: 'Predicted change in ' + y + ' per unit of ' + x + '.',
    intercept: 'Predicted ' + y + ' when ' + x + ' equals zero.',
    meanX: 'The mean of ' + x + ' uses complete pairs.',
    meanY: 'The mean of ' + y + ' uses complete pairs.',
    percentX: a.strata
      ? 'Within each group, percentages use the total for each category of ' + x + '.'
      : table.displayHeaders
        ? 'Each nonempty column totals 100% within a category of ' + x + '.'
        : 'Percentages total 100% within each observed category of ' + x + '.',
    percentY: a.strata
      ? 'Within each group, percentages use the total for each category of ' + y + '.'
      : table.displayHeaders
        ? 'Each nonempty row totals 100% within a category of ' + y + '.'
        : 'Percentages total 100% within each observed category of ' + y + '.',
    percentTotal: 'Each cell is a percentage of all complete pairs in its table.',
  }[stat]
  return text ? (
    <div className="stat-detail">
      <p>{text}</p>
    </div>
  ) : null
}

export function Explore({ a, indices, selected, update, choose, onFull, switchTo }) {
  const { pair, individual, picked } = selected
  const showPair = !!pair && !a.c.individualFirst
  const picker = showPair ? pair : individual
  const { scope, keys } = individual
  function changeScope(scope) {
    const next = individualSelection(a, { ...individual, scope })
    update({
      individual: { scope, keys: next.keys, active: next.active },
      ...(a.c.interval?.individual && { interval: null }),
    })
  }
  function toggle(id) {
    if (!id) return update({ ...toggleStatistic(a), individual: { scope, keys: [] }, interval: null })
    const diff = showPair
      ? toggleStatistic(a, id)
      : { individual: { scope, ...toggleMeasures(individual, id) } }
    const target = a.c.interval
    if (target && Boolean(target.individual) === !showPair) {
      const remaining = showPair ? diff.statistics : diff.individual.keys
      const measure =
        target.key === 'proportionDifference'
          ? a.c.proportions?.[0]?.key
          : target.key.replace(/Difference$/, '')
      if (!remaining.includes(measure)) diff.interval = null
    }
    update(diff)
  }
  const oneAxis =
    a.r && a.method === 'explore' && individual.columns.length === 1 && individual.columns[0] === a.c.y
  const canFit =
    a.method === 'scatter' &&
    ['line', 'slope', 'intercept', 'rSquared'].includes(pair?.active) &&
    a.r?.n >= 3 &&
    a.r.xStats.sd > 0 &&
    a.r.stats.sd > 0
  function renderDetail(table, active, contrast) {
    const measure = table.keys.find((key) => twoWayPercentages.has(key))
    const stat = measure ?? (table.keys.includes(active) ? active : null)
    return (
      <>
        {stat === 'difference' ? (
          <Comparison {...{ a, update }} />
        ) : (
          stat && <Description {...{ a, stat, table }} />
        )}
        {!table.individual && !measure && a.method === 'grouped' && (
          <GroupStatistics {...{ a, update, contrast }} selected={pair} />
        )}
      </>
    )
  }
  const Panel = quickStatistics ? QuickStatistics : StatisticsMenu
  const controls = { a, pair, individual, showPair, switchTo, changeScope }
  return (
    <Panel
      sections={picker.sections}
      keys={picker.keys}
      picked={!!picked}
      onToggle={toggle}
      onFull={onFull}
      controls={quickStatistics ? controls : <PickerControls {...controls} />}
    >
      {picked > 0 &&
        ((open) => (
          <>
            <SampleTables
              {...{ a, indices, update, renderDetail }}
              individualFirst={quickStatistics && !showPair}
            />
            {oneAxis && !a.numeric && keys.includes('proportion') && (
              <div className="stat-selector">
                Highlight <Outcome {...{ a, update }} event={selectedEvent(a)} />
              </div>
            )}
            {!open && canFit && (
              <div className="stat-alternates">
                <button className="link" onClick={() => choose('regression')}>
                  Fit regression model <LuChevronRight />
                </button>
              </div>
            )}
          </>
        ))}
    </Panel>
  )
}

// The method name and alternatives belong with the result. An alternative
// here changes the computation for the same quantity, keeping the study fixed.
const explanations = {
  regression:
    'Least squares fits a line by minimizing squared prediction errors. Add predictors to adjust for other measurements.',
  correlation:
    'Pearson’s r measures linear association. Its sign gives the direction and its magnitude gives the strength.',
  pairedT:
    'Each row contributes one difference, Y minus X. A t interval uses the variation in these differences.',
  oneT: 'The t interval uses the sample standard deviation to estimate uncertainty.',
  oneZ: 'The z interval requires a known population standard deviation.',
  twoT: 'Welch’s method uses a separate estimate of the variance in each independent sample.',
  oneProp:
    'The Wilson interval estimates the proportion. The z test uses a normal approximation under the null hypothesis.',
  binomial: 'The exact method uses binomial probabilities and a Clopper–Pearson interval.',
  twoProp:
    'The difference and interval are in percentage points (pp). The interval uses each sample proportion separately. The test pools them under the hypothesis of equal proportions.',
  chiSquare:
    'The chi-square statistic measures discrepancies from the counts expected under independence.',
  gof: 'The chi-square statistic compares observed counts to a proposed distribution. Change the proportions in settings.',
  anova: 'The F statistic compares variation between group means with variation within groups.',
}
export function Calculation({ a, choose }) {
  const options = [
    [
      ['oneT', 'Sample SD'],
      ['oneZ', 'Known population SD'],
    ],
    [
      ['oneProp', 'Wilson interval'],
      ['binomial', 'Exact binomial'],
    ],
  ].find((set) => !a.c.wide && set.some(([id]) => id === a.method))
  return (
    <div className="calculation">
      <div className="calculation-label">
        <LuLineChart />
        How it’s calculated
      </div>
      <p>{explanations[a.method]}</p>
      {options && (
        <div className="calculation-options">
          {options.map(([id, label]) => (
            <button
              key={id}
              aria-pressed={a.method === id}
              onClick={() => a.method !== id && choose(id)}
            >
              {a.method === id && <LuCheck />}
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
