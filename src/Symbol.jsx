import React from 'react'

// Each path is centered at its centroid. Normalize by area so changing shape
// preserves the quantity shown by size. A plus is made of five unit squares.
const square = { d: 'M-1 -1H1V1H-1Z', area: 4 }
const triangle = { d: `M0 -2L${Math.sqrt(3)} 1H${-Math.sqrt(3)}Z`, area: 3 * Math.sqrt(3) }
const plus = { d: 'M-.5 -1.5h1v1h1v1h-1v1h-1v-1h-1v-1h1Z', area: 5 }
const paths = {
  square,
  diamond: { ...square, angle: 45 },
  triangle,
  'triangle-down': { ...triangle, angle: 180 },
  plus,
  cross: { ...plus, angle: 45 },
}

export function PointSymbol({ shape = 'circle', x, y, r, ...props }) {
  const path = paths[shape]
  if (!path) return <circle cx={x} cy={y} r={r} {...props} />
  const scale = r * Math.sqrt(Math.PI / path.area)
  return (
    <path
      d={path.d}
      transform={`translate(${x} ${y}) rotate(${path.angle ?? 0}) scale(${scale})`}
      vectorEffect="non-scaling-stroke"
      strokeLinejoin="round"
      {...props}
    />
  )
}
