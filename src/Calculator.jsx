import React, { useMemo, useState } from 'react'
import { LuChevronDown, LuChevronUp, LuEqual } from 'react-icons/lu'
import { fmt } from './analysis.js'
import { calculate } from './formula.js'
import { FormulaHelp, FormulaInput } from './FormulaInput.jsx'

const headLength = 5
const count = (n) => n.toLocaleString()

function Result({ result }) {
  if (result.error) return <p className="ds-formula-preview ds-formula-error">{result.error}</p>
  if (result.kind === 'scalar')
    return result.value == null ? (
      <p>Undefined</p>
    ) : (
      <output className="ds-calc-value" title={String(result.value)}>
        {fmt(result.value, 4)}
      </output>
    )
  const { values, missing, invalid } = result
  const head = values.slice(0, headLength).map((v) => fmt(v, 4))
  return (
    <>
      <p className="ds-calc-column">
        {count(values.length)} {values.length === 1 ? 'value' : 'values'}
        {head.length > 0 && ': '}
        <b>
          {head.join(', ')}
          {values.length > headLength && ', …'}
        </b>
      </p>
      {missing + invalid > 0 && (
        <p>
          {[missing > 0 && count(missing) + ' missing', invalid > 0 && count(invalid) + ' undefined']
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
    </>
  )
}

// The answer is never stored. It follows the worksheet's rows and filters.
export function Calculator({ data, indices, filtered, leftOut = 0, plotName }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const result = useMemo(() => {
    if (!open || !text.trim()) return null
    try {
      return calculate(data, text, indices)
    } catch (error) {
      return { error: error.message }
    }
  }, [data, indices, text, open])
  return (
    <section className="ds-calc" aria-label="Calculator">
      <button
        type="button"
        className="ds-calc-toggle"
        aria-expanded={open}
        aria-controls={open ? 'worksheet-calculator' : undefined}
        onClick={() => setOpen(!open)}
      >
        <LuEqual />
        Calculator
        {open ? <LuChevronDown /> : <LuChevronUp />}
      </button>
      {open && (
        <div id="worksheet-calculator" className="ds-form ds-calc-body">
          <div className="ds-calc-input">
            <FormulaInput data={data} label="Expression" value={text} onChange={setText} summary autoFocus />
          </div>
          <div className="ds-calc-result" role="status">
            {result && <Result result={result} />}
            {(filtered || leftOut > 0) && (
              <p>
                Using {count(indices.length)} of {count(data.rows.length)} rows ({filtered && 'filters'}
                {filtered && leftOut > 0 && ' and '}
                {leftOut > 0 && count(leftOut) + ' left out'} for {plotName})
              </p>
            )}
          </div>
          <FormulaHelp rows="the rows that pass this plot’s filters, where their argument is defined">
            Results are not saved. To save a column, choose <b>Add variable → Formula</b> from the + menu. It
            uses every row unless you choose to apply the filters.
          </FormulaHelp>
        </div>
      )}
    </section>
  )
}
