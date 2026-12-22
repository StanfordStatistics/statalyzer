import React, { useId, useMemo, useRef, useState } from 'react'
import { Modal } from './ui.jsx'
import { distributions, distribution, calculateProbability, probabilityPlot } from './probability.js'
import './probability.css'

const regions = {
  below: 'Below',
  above: 'Above',
  between: 'Between',
  outside: 'Outside',
  percentile: 'Percentile',
}
const left = 28,
  right = 572,
  base = 184,
  top = 34
function format(value, digits = 5) {
  if (value === 0) return '0'
  const text =
    Math.abs(value) < 1e-4 || Math.abs(value) >= 1e7
      ? value.toExponential(3)
      : String(+value.toPrecision(digits))
  return text.replace(/^-/, '−')
}

function defaults(type) {
  const { fields, bounds } = distributions[type]
  return {
    type,
    ...Object.fromEntries(fields.map(([key, , value]) => [key, value])),
    lower: bounds[0],
    upper: bounds[1],
    percentile: 95,
  }
}

function axisTicks([min, max], discrete) {
  const width = (max - min) / 6
  const scale = 10 ** Math.floor(Math.log10(width))
  let gap = [1, 2, 2.5, 5, 10].find((v) => v * scale >= width) * scale
  if (discrete) gap = Math.max(1, Math.ceil(gap))
  const ticks = []
  for (let i = 0; i < 10; i++) {
    const x = (Math.ceil(min / gap) + i) * gap
    if (x > max) break
    ticks.push(x)
  }
  return ticks
}

function ProbabilityChart({ model, plot, result, region, change }) {
  const { domain, discrete } = model
  const [min, max] = domain
  const { points } = plot
  const clip = useId().replace(/:/g, '')
  const drag = useRef(null)
  const x = (value) => left + ((right - left) * (value - min)) / (max - min)
  const y = (height) => base - (base - top) * height
  const clamp = (px) => Math.max(left, Math.min(right, px))
  const path =
    !discrete &&
    points
      .map(
        ({ x: value, height }, i) => (i ? 'L' : 'M') + x(value).toFixed(2) + ' ' + y(height).toFixed(2),
      )
      .join(' ')
  const area = path + ' V' + base + ' H' + left + ' Z'
  const [first, second] = result.markers
  const close = second != null && x(second) - x(first) < 74
  const readOnly = region === 'percentile'

  function pointer(e) {
    if (readOnly || (e.type === 'pointermove' && !drag.current)) return
    const svg = e.currentTarget
    const point = svg.createSVGPoint()
    point.x = e.clientX
    point.y = e.clientY
    const px = clamp(point.matrixTransform(svg.getScreenCTM().inverse()).x)
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return
      svg.setPointerCapture(e.pointerId)
      const isLower = second != null && px < (x(first) + x(second)) / 2
      drag.current = { key: isLower ? 'lower' : 'upper', id: e.pointerId }
    }
    if (drag.current?.id !== e.pointerId) return
    let value = min + ((max - min) * (px - left)) / (right - left)
    if (discrete) value = Math.max(Math.ceil(min), Math.min(Math.floor(max), Math.round(value)))
    else {
      const precision = Math.max(0, Math.min(12, 3 - Math.floor(Math.log10(max - min))))
      value = Number(value.toFixed(precision))
    }
    const { key } = drag.current
    if (second != null) value = key === 'lower' ? Math.min(value, second) : Math.max(value, first)
    change(key, value)
  }

  return (
    <svg
      className={'pc-chart' + (readOnly ? '' : ' pc-active')}
      viewBox="0 0 600 218"
      role="img"
      aria-label={'Distribution with shaded probability ' + format(result.probability)}
      onPointerDown={pointer}
      onPointerMove={pointer}
      onLostPointerCapture={() => {
        drag.current = null
      }}
    >
      <defs>
        <clipPath id={clip}>
          {result.regions.map(([lo, hi], i) => {
            const offset = discrete ? 0.5 : 0
            const start = clamp(x(lo - offset)),
              end = clamp(x(hi + offset))
            return <rect key={i} x={start} width={Math.max(0, end - start)} y="0" height={base} />
          })}
        </clipPath>
      </defs>
      {discrete ? (
        <g>
          {['#dfe2ec', 'var(--accent)'].map((fill, j) => (
            <g key={fill} fill={fill} clipPath={j ? 'url(#' + clip + ')' : undefined}>
              {points.map(({ start, end, height }) => {
                const width = x(end) - x(start)
                const gap = Math.min(5, 0.12 * width)
                return (
                  <rect
                    key={start}
                    x={x(start) + gap / 2}
                    y={y(height)}
                    rx={Math.min(3, width / 10)}
                    width={width - gap}
                    height={base - y(height)}
                  />
                )
              })}
            </g>
          ))}
        </g>
      ) : (
        <>
          <path d={area} fill="#f0f1f6" />
          <path d={area} fill="var(--accent)" fillOpacity=".31" clipPath={'url(#' + clip + ')'} />
          <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2.3" />
        </>
      )}
      <line x1={left} x2={right} y1={base} y2={base} stroke="#adb3c5" />
      {axisTicks(domain, discrete).map((tick, i) => (
        <g key={i} transform={'translate(' + x(tick) + ',' + base + ')'}>
          <path d="M0 0v5" stroke="#adb3c5" />
          <text y="22" textAnchor="middle" fontSize="12" fill="var(--muted)">
            {format(tick)}
          </text>
        </g>
      ))}
      {result.markers.map((value, i) => {
        if (value < min || value > max) return null
        if (i === 1 && first === second) return null
        const anchor = close
          ? i
            ? 'start'
            : 'end'
          : x(value) < 48
            ? 'start'
            : x(value) > 552
              ? 'end'
              : 'middle'
        return (
          <g key={i} transform={'translate(' + x(value) + ',0)'} fill="var(--accent)">
            <line y1="23" y2={base} stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="4 3" />
            <circle cy={base} r="5.5" stroke="white" strokeWidth="1.5" />
            <text
              y="16"
              textAnchor={anchor}
              dx={close ? (i ? 4 : -4) : 0}
              fontWeight="600"
              fontSize="13"
            >
              {format(value)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function expression(region, result) {
  const [a, b] = result.markers.map((v) => format(v, 6))
  if (region === 'between') return 'P(' + a + ' ≤ X ≤ ' + b + ')'
  if (region === 'outside') return 'P(X ≤ ' + a + ' or X ≥ ' + b + ')'
  return 'P(X ' + (region === 'above' ? '≥ ' : '≤ ') + a + ')'
}

function probabilityText(value, percent = false) {
  if (value < 1 && value >= 0.9999995) return percent ? '> 99.9999%' : '> 0.999999'
  return percent ? format(100 * value, 6) + '%' : format(value, 7)
}

function NumberField({ label, value, onChange, step = 'any' }) {
  return (
    <label>
      {label}
      <input
        type="number"
        className="field"
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

export function Probability({ onClose }) {
  const [inputs, setInputs] = useState(() => defaults('normal'))
  const [region, setRegion] = useState('between')
  const { type } = inputs
  const change = (key, value) => setInputs((current) => ({ ...current, [key]: value }))
  const pair = region === 'between' || region === 'outside'
  const inverse = region === 'percentile'
  const { model, result, plot, error } = useMemo(() => {
    try {
      const model = distribution(type, inputs)
      const result = calculateProbability(model, { ...inputs, region })
      return { model, result, plot: probabilityPlot(model) }
    } catch (e) {
      return { error: e.message }
    }
  }, [inputs, region, type])
  const step = model?.discrete ? 1 : 'any'
  const offChart = result?.markers.some((v) => v < model.domain[0] || v > model.domain[1])

  return (
    <Modal title="Probability calculator" onClose={onClose} className="probability">
      <div className="pc-controls">
        <label>
          Distribution
          <select className="field" value={type} onChange={(e) => setInputs(defaults(e.target.value))}>
            {Object.entries(distributions).map(([key, d]) => (
              <option value={key} key={key}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        {distributions[type].fields.map(([key, label]) => (
          <NumberField
            key={key}
            label={label}
            value={inputs[key]}
            step={key === 'n' ? 1 : 'any'}
            onChange={(value) => change(key, value)}
          />
        ))}
      </div>

      <div className="pc-regions" role="group" aria-label="Probability region">
        {Object.entries(regions).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={key === region} onClick={() => setRegion(key)}>
            {label}
          </button>
        ))}
      </div>
      <div className="pc-plot">
        {error ? (
          <div className="pc-error" role="alert">
            {error}
          </div>
        ) : (
          <ProbabilityChart {...{ model, plot, result, region, change }} />
        )}
      </div>

      <div className="pc-footer">
        <div className="pc-bounds">
          {inverse ? (
            <NumberField
              label="Percentile (%)"
              value={inputs.percentile}
              onChange={(v) => change('percentile', v)}
            />
          ) : (
            <>
              {pair && (
                <NumberField
                  label="Lower bound"
                  value={inputs.lower}
                  step={step}
                  onChange={(v) => change('lower', v)}
                />
              )}
              <NumberField
                label={pair ? 'Upper bound' : 'Cutoff'}
                value={inputs.upper}
                step={step}
                onChange={(v) => change('upper', v)}
              />
            </>
          )}
        </div>
        <output className="pc-result" aria-live="polite">
          {result && (
            <>
              <span>{inverse ? 'Cutoff' : expression(region, result)}</span>
              <strong>{inverse ? format(result.cutoff, 7) : probabilityText(result.probability)}</strong>
              <span>
                {inverse
                  ? expression(region, result) + ' = ' + format(result.probability, 7)
                  : probabilityText(result.probability, true)}
              </span>
            </>
          )}
        </output>
      </div>
      <p className="pc-tip">
        {offChart
          ? 'A cutoff is beyond the plotted range. The calculation includes the full tails.'
          : inverse
            ? model?.discrete
              ? 'The cutoff is the smallest count that reaches this cumulative probability.'
              : 'Enter a percentile to find the value with that percentage of the distribution below it.'
            : 'Drag a cutoff on the graph or enter a value.'}
        {type === 'geometric' && ' X counts trials up to and including the first success.'}
        {model?.discrete && !inverse && ' Counts at the endpoints are included.'}
        {model?.discrete && plot.step > 1 && ' Bars group up to ' + plot.step + ' counts.'}
      </p>
    </Modal>
  )
}
