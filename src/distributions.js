// Work in upper tails directly. Subtracting a CDF near one loses small p-values.
const EPS = 2e-15
const LIMIT = 20000
const tiny = (value) => (Math.abs(value) < 1e-300 ? 1e-300 : value)
const probability = (value) => Math.max(0, Math.min(1, value))

// Stirling series after applying Γ(x+1) = xΓ(x) up to a safe argument.
function correction(x) {
  const q = 1 / (x * x)
  return (1 / 12 - q * (1 / 360 - q * (1 / 1260 - q * (1 / 1680 - q / 1188)))) / x
}

const HALF_LOG_TWO_PI = Math.log(2 * Math.PI) / 2
function logGamma(x) {
  let term = 0
  while (x < 12) term -= Math.log(x++)
  return term + HALF_LOG_TWO_PI + (x - 0.5) * Math.log(x) - x + correction(x)
}

function logBeta(a, b) {
  // Keep large log-gamma terms from cancelling, e.g. for a t test with large df.
  if (b < a) return logBeta(b, a)
  if (b < 12) return logGamma(a) + logGamma(b) - logGamma(a + b)
  const common = -(b - 0.5) * Math.log1p(a / b) + correction(b) - correction(a + b)
  if (a < 12) return logGamma(a) - a * Math.log(a + b) + a + common
  return HALF_LOG_TWO_PI - 0.5 * Math.log(a + b) - (a - 0.5) * Math.log1p(b / a) + correction(a) + common
}

// Regularized incomplete gamma. Sum the lower series below the mode
// and use a continued fraction in the upper tail.
function gammaRatio(a, x, upper = true) {
  if (x === 0) return upper ? 1 : 0
  if (x === Infinity) return upper ? 0 : 1
  const factor = Math.exp(a * Math.log(x) - x - logGamma(a))
  if (x < a + 1) {
    let term = 1 / a
    let sum = term
    for (let i = 1; i <= LIMIT; i++) {
      term *= x / (a + i)
      sum += term
      if (term <= sum * EPS) return probability(upper ? 1 - factor * sum : factor * sum)
    }
  } else {
    let b = x + 1 - a
    let c = 1e300
    let d = 1 / b
    let fraction = d
    for (let i = 1; i <= LIMIT; i++) {
      const coefficient = i * (a - i)
      b += 2
      d = 1 / tiny(b + coefficient * d)
      c = tiny(b + coefficient / c)
      const change = c * d
      fraction *= change
      if (Math.abs(change - 1) < EPS)
        return probability(upper ? factor * fraction : 1 - factor * fraction)
    }
  }
  throw new Error('The gamma calculation did not converge for these data.')
}

// Modified Lentz iteration for the incomplete beta continued fraction.
function betaFraction(x, a, b) {
  let c = 1
  let d = 1 / tiny(1 - ((a + b) * x) / (a + 1))
  let fraction = d
  for (let i = 1; i <= LIMIT; i++) {
    const u = a + 2 * i
    const even = (i * (b - i) * x) / ((u - 1) * u)
    d = 1 / tiny(1 + even * d)
    c = tiny(1 + even / c)
    fraction *= c * d
    const odd = (-(a + i) * (a + b + i) * x) / (u * (u + 1))
    d = 1 / tiny(1 + odd * d)
    c = tiny(1 + odd / c)
    const change = c * d
    fraction *= change
    if (Math.abs(change - 1) < EPS) return fraction
  }
  throw new Error('The beta calculation did not converge for these data.')
}

export function betaCDF(x, a, b) {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const factor = Math.exp(a * Math.log(x) + b * Math.log1p(-x) - logBeta(a, b))
  return probability(
    x < (a + 1) / (a + b + 2)
      ? (factor * betaFraction(x, a, b)) / a
      : 1 - (factor * betaFraction(1 - x, b, a)) / b,
  )
}

export function betaQuantile(p, a, b) {
  if (p > 0.5) return 1 - betaQuantile(1 - p, b, a)
  let low = 0,
    high = 1
  for (let i = 0; i < 96; i++) {
    const mid = (low + high) / 2
    if (mid === low || mid === high) break
    if (betaCDF(mid, a, b) < p) low = mid
    else high = mid
  }
  return (low + high) / 2
}

export function chiSquareSF(x, df) {
  return gammaRatio(df / 2, x / 2)
}

export function chiSquareCDF(x, df) {
  return gammaRatio(df / 2, x / 2, false)
}

export function fSF(x, df1, df2) {
  return betaCDF(df2 / (df2 + df1 * x), df2 / 2, df1 / 2)
}

export function normalSF(x) {
  const tail = gammaRatio(0.5, (x * x) / 2) / 2
  return x < 0 ? 1 - tail : tail
}

export function tSF(x, df) {
  const square = x * x
  const tail =
    square < 1
      ? (1 - betaCDF(square / (df + square), 0.5, df / 2)) / 2
      : betaCDF(df / (df + square), df / 2, 0.5) / 2
  return x < 0 ? 1 - tail : tail
}

// A missing df denotes a standard normal reference distribution.
export function tailProbability(statistic, alternative, df) {
  const sf = (x) => (df == null ? normalSF(x) : tSF(x, df))
  if (alternative === 'less') return sf(-statistic)
  if (alternative === 'greater') return sf(statistic)
  return 2 * sf(Math.abs(statistic))
}

export function criticalValue(alpha, df) {
  if (alpha > 0.5) return -criticalValue(1 - alpha, df)
  if (alpha === 0.5) return 0
  const sf = (x) => (df == null ? normalSF(x) : tSF(x, df))
  let low = 0,
    high = 1
  while (sf(high) > alpha) high *= 2
  for (let i = 0; i < 55; i++) {
    const mid = (low + high) / 2
    if (sf(mid) > alpha) low = mid
    else high = mid
  }
  return (low + high) / 2
}
