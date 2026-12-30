import React, { useState } from 'react'
import {
  LuArrowLeft,
  LuSlidersHorizontal,
  LuChevronDown,
  LuChevronRight,
  LuLightbulb,
  LuMoveHorizontal,
  LuInfo,
  LuListChecks,
  LuPlus,
} from 'react-icons/lu'
import { detailTable } from './analysisTables.js'
import { AnalysisTable, ResultTable } from './AnalysisTable.jsx'
import { Prediction } from './Prediction.jsx'
import { IconButton, Menu, Modal } from './ui.jsx'
import {
  fmt,
  prob,
  estimateName,
  short,
  unit,
  methods,
  canSetNull,
  pairMethods,
  propMethods,
} from './analysis.js'
import { sampleLine } from './sample.js'
import './result-controls.css'

import { testOnly, testing, resultTitle, checks } from './resultHelpers.js'
export { resultTitle } from './resultHelpers.js'

const caution = 'If you chose the claim after seeing the plot, treat this test as exploratory.'

function equation(a) {
  const { intercept, coefficients } = a.r
  return (
    'ŷ = ' +
    fmt(intercept) +
    coefficients
      .slice(1)
      .map(
        (b, i) =>
          (b >= 0 ? ' + ' : ' − ') +
          fmt(Math.abs(b)) +
          'x' +
          (coefficients.length > 2 ? '₁₂₃₄₅₆₇₈₉'[i] || '[' + (i + 1) + ']' : ''),
      )
      .join('')
  )
}
const altSymbols = { 'two-sided': '≠', greater: '>', less: '<' }
export function interpret(a) {
  const { r, c, method, yName, xName } = a
  const y = short(yName),
    x = short(xName),
    suffix = unit(yName) ? ' ' + unit(yName) : ''
  const percent = (v) => fmt(100 * v, 1) + '%'
  const pText =
    !testing(a) || r.pValue == null
      ? ''
      : ` Under the null hypothesis, the probability of a result at least this extreme is ${prob(r.pValue)}.`
  switch (method) {
    case 'regression': {
      const k = unit(xName)
      return `For each additional ${k || 'unit'} of ${x.toLowerCase()}, the model predicts ${fmt(Math.abs(r.slope))}${suffix || ' units'} ${r.slope < 0 ? 'less' : 'more'} ${y.toLowerCase()}${c.extras.length ? ', holding the other predictors fixed' : ''}. The model explains ${percent(r.rSquared)} of the variation in ${y.toLowerCase()}.`
    }
    case 'scatter':
    case 'correlation':
      if (r.r == null)
        return 'A sample correlation needs at least two complete pairs and variation in both variables.'
      return (
        `${y} and ${x} have a sample correlation of ${fmt(r.r, 3)}.` +
        (r.r === 0
          ? ' The sample shows no linear association.'
          : ` Larger values of ${x.toLowerCase()} tend to occur with ${r.r < 0 ? 'smaller' : 'larger'} values of ${y.toLowerCase()}.`) +
        ' Correlation alone cannot establish causation.'
      )
    case 'oneProp':
    case 'binomial':
      return (
        `${r.tables[0].rows[0][2]} of ${r.n} observations have ${y} equal to “${r.success}” (${percent(r.estimate)}).` +
        (testing(a) ? ` The proposed population proportion is ${percent(c.nullValue)}.` : '')
      )
    case 'twoProp':
      return `The proportion with ${y} equal to “${r.success}” differs by ${fmt(100 * r.estimate)} percentage points (${r.groups.join(' − ')}).`
    case 'pairedT':
      return `Across ${r.n} matched pairs, the mean of the within-row differences (${y} minus ${x}) is ${fmt(r.estimate)}${suffix}.`
    case 'twoT': {
      const [first, second] = r.tables[0].rows
      const label = c.wide ? 'sample mean' : 'mean ' + y.toLowerCase()
      const gap =
        fmt(first[2]) +
        suffix +
        ' for ' +
        first[0] +
        ' and ' +
        fmt(second[2]) +
        suffix +
        ' for ' +
        second[0]
      const evidence =
        ' The ' +
        fmt(c.confidence * 100) +
        '% interval for the population difference runs from ' +
        fmt(r.ci[0]) +
        ' to ' +
        fmt(r.ci[1]) +
        suffix +
        '.'
      return (
        'The ' + label + ' was ' + gap + ', a difference of ' + fmt(r.estimate) + suffix + '.' + evidence
      )
    }
    case 'anova':
      return `The F test evaluates whether all ${r.groups.length} population means are equal.`
    case 'chiSquare':
      return (
        `This test compares observed counts with the counts expected if ${x} and ${y} were independent.` +
        pText
      )
    case 'gof':
      return (
        `This test compares ${y} counts with ${c.probText ? 'the proposed distribution' : 'equal proportions across categories'}.` +
        pText
      )
    case 'counts':
      return `Each cell counts a combination of ${y} and ${x}. In the full summary, each row shows a level of ${x}. Use percentages to compare groups of different sizes.`
    case 'grouped':
      return `Compare the centers and spreads of ${y.toLowerCase()} across the ${a.groups.length} groups. The overall mean weights each group by its sample size.`
    case 'explore':
      return a.numeric
        ? `The median ${y.toLowerCase()} is ${fmt(r.stats.median)}${suffix}. The middle half of the values lie between ${fmt(r.stats.q1)} and ${fmt(r.stats.q3)}${suffix}.`
        : `“${r.freq[0][0]}” appears in ${r.freq[0][1]} of ${r.n} complete rows (${percent(r.freq[0][1] / r.n)}).`
    default:
      return (
        `The sample mean of ${y.toLowerCase()} is ${fmt(r.estimate)}${suffix}.` +
        (testing(a)
          ? ` Compare the interval with the proposed population mean of ${fmt(c.nullValue)}${suffix}.`
          : ` The ${percent(c.confidence)} confidence interval for the population mean runs from ${fmt(r.ci[0])} to ${fmt(r.ci[1])}${suffix}.`)
      )
  }
}
export function Settings({ a, update, onClose }) {
  const { c, method, outcomes } = a
  const [draft, set] = useState(c)
  const patch = (diff) => set({ ...draft, ...diff })
  const fixed = ['chiSquare', 'gof', 'anova'].includes(method)
  const showTest = testing(a)
  const editNull = showTest && canSetNull.includes(method)
  const prop = propMethods.includes(method)
  const [error, fail] = useState('')
  function apply(e) {
    e.preventDefault()
    if (method === 'oneZ' && !(+draft.sigma > 0))
      return fail('Enter a positive population standard deviation.')
    if (editNull && prop && !(+draft.nullValue > 0 && +draft.nullValue < 1))
      return fail('Use a null proportion strictly between 0 and 1.')
    if (method === 'gof' && draft.probText) {
      const ps = draft.probText
        .trim()
        .split(/[,\s]+/)
        .map(Number)
      if (
        ps.length !== outcomes.length ||
        ps.some((p) => !(p > 0)) ||
        Math.abs(ps.reduce((a, b) => a + b, 0) - 1) > 1e-8
      )
        return fail('Enter one positive probability per category, totaling 1.')
    }
    update({
      ...draft,
      confidence: +draft.confidence,
      nullValue: +draft.nullValue,
      sigma: draft.sigma === '' ? '' : +draft.sigma,
    })
    onClose()
  }
  return (
    <Modal title="Analysis settings" onClose={onClose}>
      <form className="form" onSubmit={apply}>
        <p className="muted">
          {resultTitle(a)}
          {showTest && ' · ' + methods[method][1]}
        </p>
        {!fixed && (
          <label>
            Confidence level (%)
            <input
              className="field"
              type="number"
              min="50.01"
              max="99.99"
              step="any"
              required
              defaultValue={+(c.confidence * 100).toFixed(6)}
              onChange={(e) => patch({ confidence: +e.target.value / 100 })}
            />
          </label>
        )}
        {editNull && (
          <label>
            Null hypothesis · {estimateName(a).toLowerCase()} equals
            <input
              className="field"
              type="number"
              required
              step="any"
              value={draft.nullValue}
              onChange={(e) => patch({ nullValue: e.target.value })}
            />
          </label>
        )}
        {method === 'oneZ' && (
          <label>
            Known population standard deviation
            <input
              className="field"
              required
              type="number"
              step="any"
              min="0"
              value={draft.sigma}
              onChange={(e) => patch({ sigma: e.target.value })}
            />
          </label>
        )}
        {!fixed && showTest && (
          <label>
            Alternative hypothesis
            <select
              className="field"
              value={draft.alternative}
              onChange={(e) => patch({ alternative: e.target.value })}
            >
              <option value="two-sided">Different from (≠) · two-sided</option>
              <option value="greater">Greater than (&gt;)</option>
              <option value="less">Less than (&lt;)</option>
            </select>
          </label>
        )}
        {method === 'gof' && (
          <label>
            Expected proportions in order · {outcomes.join(', ')}
            <input
              className="field"
              placeholder="Leave blank for equal shares"
              value={draft.probText ?? ''}
              onChange={(e) => patch({ probText: e.target.value })}
            />
          </label>
        )}
        {fixed && method !== 'gof' && (
          <p>
            {method === 'anova'
              ? 'The null hypothesis assumes all group means are equal.'
              : 'The null hypothesis assumes the variables are independent.'}{' '}
            This test uses the upper tail.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="btn primary">Apply settings</button>
      </form>
    </Modal>
  )
}
export function Confidence({ c, update }) {
  const [custom, edit] = useState(false)
  if (custom)
    return (
      <span className="custom-confidence">
        <input
          autoFocus
          aria-label="Custom confidence level (%)"
          type="number"
          className="field"
          min="0.01"
          max="99.99"
          step="0.01"
          defaultValue={+(c.confidence * 100).toFixed(2)}
          required
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              e.preventDefault()
              edit(false)
            }
            if (e.key === 'Enter' && e.target.reportValidity()) e.target.blur()
          }}
          onBlur={(e) => {
            if (e.target.validity.valid) update({ confidence: e.target.valueAsNumber / 100 })
            edit(false)
          }}
        />
        %
      </span>
    )
  return (
    <Menu
      className="confidence"
      label="Confidence level"
      align="right"
      trigger={
        <>
          {fmt(c.confidence * 100)}% <LuChevronDown />
        </>
      }
      items={[
        ...[0.8, 0.9, 0.95, 0.98, 0.99].map((confidence) => ({
          label: fmt(confidence * 100) + '%',
          selected: c.confidence === confidence,
          onClick: () => update({ confidence }),
        })),
        { label: 'Custom…', onClick: () => edit(true) },
      ]}
    />
  )
}
function displayEstimate(a, value, precision = 3) {
  const { method } = a
  if (method === 'twoProp') return fmt(100 * value, 2) + ' pp'
  if (propMethods.includes(method)) return fmt(100 * value, 2) + '%'
  if (['oneT', 'oneZ', 'twoT', 'pairedT'].includes(method) && unit(a.yName))
    return fmt(value, precision) + ' ' + unit(a.yName)
  return fmt(value, precision)
}
function Interval({ a, update }) {
  const { r, c, method } = a
  const [lo, hi] = r.ci
  const move = testing(a) && ['twoT', 'pairedT', 'oneT', 'oneZ'].includes(method)
  const lower = Number.isFinite(lo) ? lo : r.estimate - Math.abs(hi - r.estimate)
  const upper = Number.isFinite(hi) ? hi : r.estimate + Math.abs(lo - r.estimate)
  const span = upper - lower || 1
  const min = move
    ? Math.min(lower, method === 'oneT' || method === 'oneZ' ? lower : 0) - span * 0.5
    : lower - span * 0.13
  const max = move
    ? Math.max(upper, method === 'oneT' || method === 'oneZ' ? upper : 0) + span * 0.5
    : upper + span * 0.13
  const pct = (v) => Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100)) + '%'
  const offScale = move && (c.nullValue < min || c.nullValue > max)
  const caption = method === 'regression' ? 'Slope interval' : 'Confidence interval'
  return (
    <div className="interval">
      <div className="between">
        <b>{caption}</b>
        <Confidence c={c} update={update} />
      </div>
      <div className="rail">
        <span className="ci-track" />
        <span
          className="ci-line"
          style={{ left: pct(lower), width: ((upper - lower) / (max - min)) * 100 + '%' }}
        />
        <span className="ci-dot" style={{ left: pct(r.estimate) }} />
        {move && (
          <>
            <span
              className={'ci-null ' + (offScale ? 'off' : '')}
              title={offScale ? 'Null value outside displayed range' : 'Null value'}
              style={{ left: pct(c.nullValue) }}
            />
            <input
              type="range"
              step="any"
              aria-label="Move null hypothesis"
              min={min}
              max={max}
              value={c.nullValue}
              onChange={(e) => update({ nullValue: +Number(e.target.value).toPrecision(4) })}
            />
          </>
        )}
      </div>
      {move ? (
        <div className="bounds effect-bounds">
          <span>
            {fmt(lo, 3)} to {fmt(hi, 3)} {unit(a.yName)}
          </span>
          {offScale && <span>Null off scale</span>}
        </div>
      ) : (
        <div className="between bounds">
          <span>{displayEstimate(a, lo)}</span>
          <span>{displayEstimate(a, hi)}</span>
        </div>
      )}
      {move && (
        <label className="null-input">
          <LuMoveHorizontal /> Null value
          <input
            className="field"
            type="number"
            key={c.nullValue}
            defaultValue={c.nullValue}
            step="any"
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.target.blur()
            }}
            onBlur={(e) => {
              if (e.target.value !== '' && +e.target.value !== c.nullValue)
                update({ nullValue: +e.target.value })
              else e.target.value = c.nullValue
            }}
          />
        </label>
      )}
    </div>
  )
}
export function metrics(a) {
  const { r, method, c } = a
  const showTest = testing(a)
  let items = []
  if (method === 'regression') {
    items = [
      ['R-squared (R²)', fmt(r.rSquared, 3)],
      ...(!c.extras.length
        ? [['Correlation (r)', fmt(Math.sign(r.slope) * Math.sqrt(r.rSquared), 3)]]
        : [['Adjusted R²', fmt(r.adjustedRSquared, 3)]]),
      ['Slope', fmt(r.slope)],
      ['Intercept', fmt(r.intercept)],
    ]
  } else if (method === 'scatter') {
    items = [
      ['Correlation (r)', fmt(r.r, 3)],
      ['Slope', fmt(sampleLine(a)?.slope, 3)],
      ['Mean of ' + short(a.xName), fmt(r.xStats.mean)],
      ['Mean of ' + short(a.yName), fmt(r.stats.mean)],
    ]
  } else if (method === 'explore') {
    const s = r.stats
    items = s
      ? [
          ['Mean', fmt(s.mean)],
          ['Median', fmt(s.median)],
          ['Std. deviation', fmt(s.sd)],
          ['Minimum', fmt(s.min)],
          ['First quartile', fmt(s.q1)],
          ['Third quartile', fmt(s.q3)],
          ['Maximum', fmt(s.max)],
          ['IQR', fmt(s.iqr)],
        ]
      : [
          ['Categories', r.freq.length],
          ...r.freq.slice(0, 7).map(([name, n]) => [name, n + ' (' + fmt((100 * n) / r.n, 1) + '%)']),
        ]
  } else if (method === 'grouped') {
    items = r.byGroup.slice(0, 7).map(([name, s]) => [name, fmt(s.mean) + ' (n = ' + s.n + ')'])
  } else if (method === 'counts') {
    items = [
      [short(a.xName) + ' levels', a.groups.length],
      [short(a.yName) + ' levels', a.outcomes.length],
      ['Total count', r.n],
    ]
  } else {
    if (r.estimate != null) items.push([estimateName(a), displayEstimate(a, r.estimate)])
    if (r.se != null && (showTest || !propMethods.includes(method)))
      items.push([
        method === 'twoProp' ? 'Pooled null SE' : method === 'oneProp' ? 'Null SE' : 'Standard error',
        displayEstimate(a, r.se),
      ])
    if (showTest && r.statistic != null)
      items.push([
        r.statisticName === 'Successes' ? 'Successes' : r.statisticName + ' statistic',
        fmt(r.statistic, 3),
      ])
    if (r.df != null)
      items.push(['Degrees of freedom', Array.isArray(r.df) ? r.df.join(', ') : fmt(r.df)])
  }
  if (showTest && r.pValue != null)
    items.push([method === 'regression' ? 'P-value (slope)' : 'P-value', prob(r.pValue)])
  return items
}
function Table({ a, table, hideTests }) {
  if (hideTests) {
    const keep = (_, i) => !['t', 'p-value'].includes(table.headers[i])
    table = {
      ...table,
      headers: table.headers.filter(keep),
      rows: table.rows.map((row) => row.filter(keep)),
    }
  }
  return <ResultTable table={detailTable(a, table)} />
}
function Claim({ a }) {
  const { c, method } = a
  if (method === 'anova') return <>H₀ · All group means are equal</>
  if (method === 'chiSquare') return <>H₀ · The variables are independent</>
  if (method === 'gof') return <>H₀ · {c.probText ? 'Specified proportions' : 'Equal proportions'}</>
  const target = estimateName(a)
  return (
    <>
      H₀ · {target} = {displayEstimate(a, c.nullValue, 4)}
      <br />
      H₁ · {target} {altSymbols[c.alternative]} {displayEstimate(a, c.nullValue, 4)}
    </>
  )
}
export function FullResults({ a }) {
  const { r, c, method } = a
  const showTest = testing(a)
  const { assumptions, warnings } = checks(a)
  return (
    <div className="full-output">
      <p>
        {a.data.name} · {a.yName}
        {a.xName ? ' by ' + a.xName : ''}
        {c.extras.map((i) => ' + ' + a.data.columns[i].name).join('')} · {fmt(r.n)} complete observations
        · {fmt(a.missing)} missing{a.omitted > 0 && ' · ' + a.omitted + ' outside the selected groups'}
      </p>

      {pairMethods.includes(method) && (
        <p>
          {r.groups.join(' − ')} · {c.wide ? 'Independent columns' : 'Independent groups'}
        </p>
      )}
      {r.success != null && <p>Event · {r.success}</p>}
      {showTest && (
        <p>
          <Claim a={a} />
        </p>
      )}
      {showTest && <p className="test-caution">{caution}</p>}
      {method === 'regression' && <p>{equation(a)}</p>}
      <p>{interpret(a)}</p>
      <div className="metrics">
        {metrics(a).map(([key, v], i) => (
          <div key={i}>
            <span>{key}</span>
            <b>{v}</b>
          </div>
        ))}
        {r.ci && (
          <div>
            <span>
              {fmt(c.confidence * 100)}% interval for {estimateName(a).toLowerCase()}
            </span>
            <b>
              {displayEstimate(a, r.ci[0], 4)} to {displayEstimate(a, r.ci[1], 4)}
            </b>
          </div>
        )}
        {method === 'regression' && (
          <div>
            <span>Residual standard error</span>
            <b>
              {fmt(r.residualSE, 4)} (df = {r.df})
            </b>
          </div>
        )}
      </div>
      {r.tables.map((table, i) => (
        <Table a={a} key={i} table={table} hideTests={method === 'regression' && !showTest} />
      ))}
      {warnings.map((w) => (
        <p key={w} className="warning">
          {w}
        </p>
      ))}
      {assumptions.length > 0 && (
        <>
          <h3>Assumptions and checks</h3>
          <ul>
            {assumptions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </>
      )}
      {method === 'regression' && (c.color >= 0 || c.size >= 0 || c.shape >= 0) && (
        <p>Categorical color and shape define groups. Only the listed predictors enter each model.</p>
      )}
    </div>
  )
}
export function Results({
  a,
  update,
  settings,
  onBack,
  indices,
  detail,
  selectedEntry,
  selectEntry,
  groupLabel,
  onSaveColumn,
}) {
  const title = resultTitle(a)
  return (
    <section className="card results">
      <div className="card-head result-heading">
        <IconButton label="Back to sample statistics" onClick={onBack}>
          <LuArrowLeft />
        </IconButton>
        <h2 className={title.length > 20 ? 'long-title' : ''}>{title}</h2>
        <IconButton label="Analysis settings" onClick={settings}>
          <LuSlidersHorizontal />
        </IconButton>
      </div>
      <AnalysisTable {...{ a, indices, selectedEntry, selectEntry }} />
      {a.strata && (
        <div className="result-group">
          Details for <b>{groupLabel}</b>
          {testing(a) && a.strata.entries.length > 1 && (
            <p>Each group is tested separately. P-values are unadjusted for multiple tests.</p>
          )}
        </div>
      )}
      {detail.r ? (
        <ResultDetails a={detail} {...{ update, settings, groupLabel, onSaveColumn }} />
      ) : (
        <p className="warning">{detail.error}</p>
      )}
    </section>
  )
}

function ResultDetails({ a, update, settings, groupLabel, onSaveColumn }) {
  const { r, method } = a
  const [full, setFull] = useState(false)
  const [prediction, showPrediction] = useState(false)
  const showTest = testing(a)
  const canToggle = !testOnly.includes(method) && r.pValue != null
  return (
    <>
      {method === 'regression' && (
        <div className="equation" title={equation(a)}>
          {equation(a)}
        </div>
      )}
      {showTest && (
        <button className="hypothesis" onClick={settings}>
          <span>
            <Claim a={a} />
          </span>
          <LuChevronRight />
        </button>
      )}
      <div className="metrics">
        {metrics(a).map(([key, v], i) => (
          <div key={i}>
            <span>{key}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {r.ci && <Interval a={a} update={update} />}
      {showTest && <p className="test-caution">{caution}</p>}
      {canToggle && (
        <button
          className="btn test-toggle"
          onClick={() => update({ test: !showTest, alternative: 'two-sided' })}
        >
          {showTest ? 'Show estimate only' : 'Test a claim'}
          {!showTest && <LuChevronRight />}
        </button>
      )}
      <div className="result-actions">
        <button className="view-output" onClick={() => setFull(true)}>
          Full results
          <LuChevronRight />
        </button>
        {method === 'regression' && (
          <button className="view-output" onClick={() => showPrediction(true)}>
            Predict
            <LuChevronRight />
          </button>
        )}
      </div>
      {method === 'regression' && onSaveColumn && (
        <div className="save-columns">
          <span>Add to worksheet</span>
          <button className="btn" onClick={() => onSaveColumn('residuals')}>
            <LuPlus />
            Residuals
          </button>
          <button className="btn" onClick={() => onSaveColumn('fitted')}>
            <LuPlus />
            Fitted values
          </button>
        </div>
      )}
      {prediction && (
        <Modal title="Make a prediction" onClose={() => showPrediction(false)}>
          {groupLabel && <p>{groupLabel}</p>}
          <Prediction a={a} />
        </Modal>
      )}
      {full && (
        <Modal className="report" title={resultTitle(a)} onClose={() => setFull(false)}>
          {groupLabel && <p>{groupLabel}</p>}
          <AnalysisTable a={a} />
          <FullResults a={a} />
        </Modal>
      )}
    </>
  )
}
export function Interpretation({ a, update }) {
  const { r, c, method } = a
  const { assumptions, warnings } = checks(a)
  const evidence = testing(a) && ['oneT', 'oneZ', 'twoT', 'pairedT'].includes(method)
  const inside = r.ci && c.nullValue >= r.ci[0] && c.nullValue <= r.ci[1]
  return (
    <div className="card interpretation">
      <div className="insight">
        <LuLightbulb />
      </div>
      <div>
        <h2>Interpretation</h2>
        <p>{interpret(a)}</p>
        {evidence && (
          <p className="evidence">
            The proposed value of {fmt(c.nullValue)} {unit(a.yName)} falls{' '}
            {inside ? 'inside' : 'outside'} the {fmt(c.confidence * 100)}% interval. Under that
            hypothesis, the probability of a statistic at least this extreme is {prob(r.pValue)}.
          </p>
        )}
        {warnings.map((w) => (
          <p className="warning" key={w}>
            <LuInfo /> {w}
          </p>
        ))}
        {assumptions.length > 0 && (
          <details>
            <summary>
              <LuListChecks />
              Check assumptions
              <LuChevronDown />
            </summary>
            <ul>
              {assumptions.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            {a.method === 'regression' && (
              <button className="link" onClick={() => update({ plot: 'Residual plot' })}>
                Show residuals <LuChevronRight />
              </button>
            )}

          </details>
        )}
      </div>
    </div>
  )
}
