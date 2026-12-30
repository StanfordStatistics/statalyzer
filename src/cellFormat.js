// Worksheet cells are rounded for display only. The stored values, the cell
// editor, calculations and exports keep full precision.

/** Decimal places in a number, ignoring floating-point error as in 0.1 + 0.2. */
function decimals(v) {
  const [mantissa, exponent = 0] = String(Number(v.toPrecision(15))).split('e')
  return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - exponent)
}

function median(values) {
  return Float64Array.from(values).sort()[Math.floor(values.length / 2)]
}

const minDecimals = 2
const maxDecimals = 8

/** Choose one number of decimal places for a column. Data with one or two
 * decimals are never rounded. Otherwise show three significant digits of a
 * typical distance from the median, so differences between rows stay visible
 * and an outlier has little influence. A constant shows four digits.
 */
export function columnDigits(values) {
  const numbers = values.filter(Number.isFinite)
  let exact = 0
  for (const v of numbers) exact = Math.max(exact, decimals(v))
  if (exact <= minDecimals) return exact
  const center = median(numbers)
  // Ignore differences that are only floating-point error.
  const distances = numbers.map((v) => Math.abs(v - center)).filter((d) => d > 1e-12 * Math.abs(center))
  const [scale, significant] = distances.length ? [median(distances), 3] : [Math.abs(center), 4]
  const needed = significant - 1 - Math.floor(Math.log10(scale))
  return Math.min(exact, maxDecimals, Math.max(minDecimals, needed))
}

/** The text shown in a cell, given its column's number of decimal places. */
export function formatCell(value, digits) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value
  const text = value.toFixed(digits)
  // A small nonzero value should not look like zero.
  return value !== 0 && Number(text) === 0 ? value.toExponential(2) : text
}
