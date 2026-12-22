import React, { useState } from 'react'
import { fmt } from './analysis.js'
import { predict } from './inference.js'
import './prediction.css'

function Bounds({ label, bounds, width }) {
  return (
    <div className="prediction-bounds">
      <div className="between">
        <span>{label}</span>
        <b>
          {fmt(bounds[0], 3)} to {fmt(bounds[1], 3)}
        </b>
      </div>
      <div className="prediction-scale" aria-hidden="true">
        <span style={{ width: width * 100 + '%' }} />
      </div>
    </div>
  )
}

export function Prediction({ a }) {
  const { inputs } = a.r.prediction
  const [draft, setDraft] = useState({})
  const reset = () => setDraft({})
  const edit = (i, value) => setDraft((current) => ({ ...current, [i]: value }))
  const values = inputs.map(({ mean }, i) => (draft[i] === '' ? NaN : Number(draft[i] ?? mean)))
  const level = fmt(100 * a.c.confidence) + '%'
  let result, error
  try {
    result = predict(a.r, values, a.c.confidence)
  } catch (e) {
    error = e.message
  }

  return (
    <div className="prediction-tool">
      <div className="between">
        <b>{inputs.length === 1 ? 'Predictor' : 'Predictors'}</b>
        <button className="link" type="button" onClick={reset}>
          Use sample {inputs.length === 1 ? 'mean' : 'means'}
        </button>
      </div>
      {inputs.map(({ name, min, max, mean }, i) => (
        <div className="prediction-input" key={i}>
          <label className="between">
            <span>
              {name}
              <small>
                Observed range {fmt(min, 3)} to {fmt(max, 3)}
              </small>
            </span>
            <input
              className="field"
              type="number"
              step="any"
              aria-label={name}
              value={draft[i] ?? +mean.toPrecision(9)}
              onChange={(e) => edit(i, e.target.value)}
            />
          </label>
          {inputs.length === 1 && (
            <input
              type="range"
              min={min}
              max={max}
              step="any"
              aria-label={'Adjust ' + name + ' within the observed range'}
              value={Number.isFinite(values[i]) ? Math.min(max, Math.max(min, values[i])) : mean}
              onChange={(e) =>
                edit(i, Math.max(min, Math.min(max, +Number(e.target.value).toPrecision(9))))
              }
            />
          )}
        </div>
      ))}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div aria-live="polite">
          <div className="prediction-value">
            <span>Predicted {a.yName}</span>
            <output>{fmt(result.estimate, 3)}</output>
          </div>
          {result.warnings.map((warning) => (
            <p key={warning} className="warning">
              {warning}
            </p>
          ))}
          {result.ci && (
            <>
              <Bounds
                label={level + ' confidence interval for the mean'}
                bounds={result.ci}
                width={Math.sqrt(result.leverage / (1 + result.leverage))}
              />
              <Bounds
                label={level + ' prediction interval for one observation'}
                bounds={result.pi}
                width={1}
              />
              <p className="prediction-note">
                Both intervals use the same scale. The prediction interval also accounts for variation
                among individual observations.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
