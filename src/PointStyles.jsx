import React from 'react'
import { channels, encodingError, usesBars } from './encodings.js'
import { PointSymbol } from './Symbol.jsx'
import { IconButton } from './ui.jsx'
import { LuX } from 'react-icons/lu'

const names = { color: 'Color', size: 'Size', shape: 'Shape' }
const hints = { color: 'Any column', size: 'Quantitative', shape: 'Categorical' }

function StyleIcon({ role, bars }) {
  return (
    <svg width="42" height="17" viewBox="0 0 42 17" aria-hidden="true">
      {[0, 1, 2].map((i) =>
        bars ? (
          <rect
            key={i}
            x={5 + i * 11}
            y={[6, 1, 9][i]}
            width="9"
            height={[11, 16, 8][i]}
            fill={['#636efa', '#ef553b', '#00cc96'][i]}
          />
        ) : (
          <PointSymbol
            key={i}
            x={6 + i * 14}
            y={9}
            r={role === 'size' ? 2 + i * 2 : 4.6}
            fill={role === 'color' ? ['#636efa', '#ef553b', '#00cc96'][i] : 'currentColor'}
            shape={role === 'shape' ? ['circle', 'square', 'triangle'][i] : 'circle'}
          />
        ),
      )}
    </svg>
  )
}

export function StyleTargets({ a, dragging, hover, type }) {
  const bars = usesBars(type)
  const name = a.data.columns[dragging].name
  const split = hover === 'row' || hover === 'col'
  return (
    <div
      className={
        'style-targets' + (split ? ' splitting' : '') + (channels.includes(hover) ? ' styling' : '')
      }
    >
      {(bars ? ['color'] : channels).map((role) => {
        const active = role === hover
        const error = encodingError(a.data, role, dragging, type)
        const hint = bars ? 'Categorical' : hints[role]
        return (
          <div
            key={role}
            data-drop-role={role}
            aria-label={names[role] + ' · ' + hint}
            className="style-hit"
          >
            <div className={'style-target' + (active ? ' active' : '') + (error ? ' incompatible' : '')}>
              <StyleIcon role={role} bars={bars} />
              <b>{names[role]}</b>
              <small>{active && !error ? name : hint}</small>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function StyleKeys({ scales, assign }) {
  return channels.map((role) => {
    const scale = scales[role]
    if (!scale) return null
    return (
      <div key={role} className="style-key" role="group" aria-label={names[role] + ' by ' + scale.name}>
        <span className="key-name">
          <span title={scale.name}>
            {names[role]} · {scale.name}
          </span>
          <IconButton label={'Clear ' + names[role]} onClick={() => assign(role, -1)}>
            <LuX />
          </IconButton>
        </span>
        {scale.entries.map(({ label, value }, i) => (
          <span className="key-entry" key={i} title={label}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <PointSymbol
                x={9}
                y={9}
                r={role === 'size' ? value * 4.2 : 5.3}
                shape={role === 'shape' ? value : 'circle'}
                fill={role === 'color' ? value : '#636781'}
              />
            </svg>
            <span>{label}</span>
          </span>
        ))}
      </div>
    )
  })
}
