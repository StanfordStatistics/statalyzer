import test from 'node:test'
import assert from 'node:assert/strict'
import { infer, predict } from '../src/inference.js'
import { criticalValue, normalSF, tSF } from '../src/distributions.js'

// Numeric fixtures independently checked against R's stats package (t.test,
// prop.test and chisq.test without continuity correction, binom.test, cor.test,
// lm, predict.lm, confint and anova). Rows are already aligned and complete.
const y = [2, 1, 6, 7, 4, 8, 9, 12, 7]
const x = [3, 2, 4, 9, 8, 7, 6, 12, 8]
const z = [3, 7, 5, 8, 9, 4, 1, 5, 7]
const two = ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B']
const three = ['A', 'A', 'B', 'B', 'B', 'C', 'C', 'C', 'C']
const events = ['Y', 'Y', 'Y', 'N', 'N', 'N', 'Y', 'Y', 'N']
const binary = (k, n) => Array.from({ length: n }, (_, i) => (i < k ? 'yes' : 'no'))
function close(actual, expected, tolerance = 1e-11) {
  if (actual === expected) return
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance * Math.abs(expected),
    'Expected ' + expected + ', received ' + actual,
  )
}
function checkValues(actual, expected) {
  assert.equal(actual.length, expected.length)
  expected.forEach((value, i) => close(actual[i], value))
}

test('inverse t and normal tails cover small samples, fractional df, and very small p-values', () => {
  close(criticalValue(0.025), 1.9599639845400534)
  close(criticalValue(0.025, 1), 12.706204736174692)
  close(criticalValue(0.025, 5.32), 2.5247641186390988)
  close(criticalValue(0.025, 1e6), 1.9599663568141061)
  close(normalSF(10), 7.619853024160526e-24)
  close(tSF(-1, 1), 0.75)
  assert.equal(tSF(Infinity, 3), 0)
})

test('one-sample t and known-SD z preserve the selected null and alternative', () => {
  const t = infer('oneT', { y, nullValue: 5 })
  close(t.estimate, 56 / 9)
  close(t.se, 1.1520245196293177)
  close(t.statistic, 1.0609342087749067)
  close(t.pValue, 0.3196961344958872)
  checkValues(t.ci, [3.5656489161004234, 8.878795528344021])
  assert.equal(t.df, 8)
  const result = infer('oneZ', { y, nullValue: 5, sigma: 2, alternative: 'greater' })
  close(result.pValue, 0.03337650758481723)
  checkValues(result.ci, [5.125653137587908, Infinity])
})

test('paired t uses row-wise y minus x and a one-sided upper bound', () => {
  const result = infer('pairedT', { y, x, alternative: 'less', confidence: 0.9 })
  close(result.estimate, -1 / 3)
  close(result.statistic, -0.4714045207910316)
  close(result.pValue, 0.3249700750814964)
  checkValues(result.ci, [-Infinity, 0.6543642442517414])
})

test('Welch t uses unequal variances, fractional degrees of freedom, and explicit group order', () => {
  const result = infer('twoT', { y, x: two })
  close(result.df, 6.536534024207586)
  close(result.estimate, -4)
  close(result.pValue, 0.08427552721273832)
  checkValues(result.ci, [-8.717435288258836, 0.7174352882588346])
  const reversed = infer('twoT', { y, x: two, groups: ['B', 'A'], alternative: 'greater' })
  close(reversed.statistic, 2.034190510862431)
  close(reversed.pValue, result.pValue / 2)
})

test('one-proportion z uses null variance and Wilson intervals even at endpoints', () => {
  const result = infer('oneProp', { y: binary(13, 40), nullValue: 0.25 })
  close(result.estimate, 0.325)
  close(result.pValue, 0.2733216782922982)
  checkValues(result.ci, [0.2008450223178271, 0.4798225381012232])
  assert.equal(infer('oneProp', { y: binary(0, 10), success: 'yes' }).ci[0], 0)
  assert.equal(infer('oneProp', { y: binary(10, 10) }).ci[1], 1)
})

test('two-proportion z uses a pooled test and unpooled interval', () => {
  const result = infer('twoProp', {
    y: [...binary(15, 40), ...binary(22, 50)],
    x: [...Array(40).fill('A'), ...Array(50).fill('B')],
  })
  close(result.estimate, -0.065)
  close(result.pValue, 0.5334515755771919)
  checkValues(result.ci, [-0.2685663450717856, 0.1385663450717856])
})

test('exact binomial uses probability ordering rather than doubling an asymmetric tail', () => {
  const exact = (k, n, nullValue, alternative) =>
    infer('binomial', { y: binary(k, n), success: 'yes', nullValue, alternative })
  const result = exact(3, 5, 0.2)
  close(result.pValue, 0.05792)
  checkValues(result.ci, [0.1466327996346732, 0.9472550494736831])
  close(exact(1, 11, 0.65).pValue, 2.068910515136716e-4)
  close(exact(32, 42, 0.3).pValue, 8.827854584483388e-10)
  close(exact(4, 8, 0.5).pValue, 1)
  close(exact(0, 12, 0.7, 'less').pValue, 5.31441e-7)
  checkValues(exact(0, 12, 0.7, 'less').ci, [0, 0.2209221919455558])
  checkValues(exact(12, 12, 0.7, 'greater').ci, [0.7790778080544442, 1])
})

test('Pearson chi-square independence tracks row and column counts and flags sparse cells', () => {
  const result = infer('chiSquare', { y: events, x: three })
  assert.deepEqual(result.observed, [
    [2, 0],
    [1, 2],
    [2, 2],
  ])
  checkValues(result.expected[0], [10 / 9, 8 / 9])
  assert.equal(result.df, 2)
  close(result.statistic, 2.25)
  close(result.pValue, 0.3246524673583497)
  assert.ok(result.warnings.length)
})

test('goodness of fit matches specified category probabilities', () => {
  const result = infer('gof', { y: three, probabilities: [0.25, 0.2, 0.55] })
  assert.deepEqual(result.observed, [2, 3, 4])
  checkValues(result.expected, [2.25, 1.8, 4.95])
  close(result.statistic, 1.0101010101010102)
  close(result.pValue, 0.6034750961171595)
  const unobserved = infer('gof', { y: ['A', 'A', 'B'], groups: ['A', 'B', 'C'] })
  assert.deepEqual(unobserved.observed, [2, 1, 0])
  close(unobserved.statistic, 2)
})

test('one-way ANOVA gives both degrees of freedom and reports sums of squares', () => {
  const result = infer('anova', { y, x: three })
  assert.deepEqual(result.df, [2, 6])
  close(result.statistic, 11.956521739130437)
  close(result.pValue, 0.008069970450715029)
  close(result.tables[1].rows[0][2], 76.3888888888889)
  close(result.tables[1].rows[1][2], 19.16666666666667)
})

test('Pearson correlation reports Fisher intervals and handles perfect correlation', () => {
  const result = infer('correlation', { y, x })
  close(result.r, 0.7982387766978665)
  close(result.pValue, 0.009909661071980821)
  checkValues(result.ci, [0.2854330180549713, 0.9557113990538254])
  const perfect = infer('correlation', { x, y: x.map((v) => -v) })
  assert.equal(perfect.pValue, 0)
  checkValues(perfect.ci, [-1, -1])
})

test('simple regression slope test agrees with Pearson correlation', () => {
  const result = infer('regression', { y, x })
  close(result.slope, 0.8711911357340721)
  close(result.intercept, 0.5110803324099694)
  close(result.se, 0.2484701014179142)
  close(result.rSquared, 0.6371851446241)
  close(result.pValue, infer('correlation', { y, x }).pValue)
  checkValues(
    result.fitted.map((f, i) => f + result.residuals[i]),
    y,
  )
})

test('multiple regression adjusts the first slope for later predictors', () => {
  const result = infer('regression', { y, predictors: [x, z], predictorNames: ['Distance', 'Age'] })
  checkValues(result.coefficients, [3.3563049853372386, 1.0058651026392964, -0.6847507331378297])
  close(result.residualSE, 1.392708985635758)
  close(result.rSquared, 0.8782087567346379)
  close(result.adjustedRSquared, 0.837611675646184)
  assert.equal(result.tables[0].rows[1][0], 'Distance')
  close(result.tables[0].rows[0][2], 1.3915303550099805)
  close(result.tables[0].rows[2][4], 0.01370228044170395)
  close(result.pValue, 0.000762286858118598)
  checkValues(result.ci, [0.6135511339634004, 1.3981790713151923])
  const exact = infer('regression', { y: x.map((v) => 4 + v), x })
  close(exact.slope, 1)
  close(exact.intercept, 4)
  assert.ok(exact.warnings.length)
  assert.equal(exact.pValue, undefined)
})

test('simple regression predicts a mean and an individual at the selected predictor value', () => {
  const fit = infer('regression', { y, x, alternative: 'greater', predictorNames: ['Age'] })
  const result = predict(fit, [7])
  close(result.estimate, 6.609418282548474)
  checkValues(result.ci, [4.835956034064873, 8.382880531032075])
  checkValues(result.pi, [1.0562217181160261, 12.16261484698092])
  assert.deepEqual(result.warnings, [])
  const center = predict(fit, [fit.prediction.inputs[0].mean])
  close(center.estimate, 56 / 9)
  close(center.leverage, 1 / y.length)
  const outside = predict(fit, [14])
  assert.match(outside.warnings[0], /Age/)
  checkValues(outside.pi, [5.6437077672717741, 19.77180469810218])
})

test('multiple prediction uses the full covariance and flags unusual combinations', () => {
  const fit = infer('regression', { y, predictors: [x, z] })
  const result = predict(fit, [4, 8], 0.9)
  close(result.estimate, 1.901759530791786)
  checkValues(result.ci, [0.2270885375073843, 3.576430524076187])
  checkValues(result.pi, [-1.280770826374998, 5.084289887958569])
  const unusual = predict(fit, [12, 1], 0.9)
  checkValues(unusual.pi, [10.820272310040087, 18.66359865770184])
  assert.match(unusual.warnings[0], /combination/)
  assert.throws(() => predict(fit, [2]), /each predictor/)
  assert.throws(() => predict(fit, [2, NaN]), /each predictor/)
})

test('an exact fit provides the point prediction and warns about missing uncertainty', () => {
  const fit = infer('regression', { y: x.map((v) => 4 + v), x })
  const result = predict(fit, [5])
  close(result.estimate, 9)
  assert.equal(result.pi, undefined)
  assert.equal(result.ci, undefined)
  assert.match(result.warnings[0], /residual variation/)
})

test('bootstrap reproduces the same estimates with a seed and resamples within groups', () => {
  const options = { y, x: two, reps: 1000, seed: 12 }
  const result = infer('bootstrap', options)
  assert.equal(result.estimate, -4)
  assert.equal(result.simulated.length, 1000)
  assert.deepEqual(result, infer('bootstrap', options))
  assert.notDeepEqual(result.simulated, infer('bootstrap', { ...options, seed: 8 }).simulated)
  assert.ok(result.simulated.every((v) => v >= -11 && v <= 3))
  const simple = infer('bootstrap', { y: [1, 5], reps: 1000 })
  assert.equal(simple.estimate, 3)
  checkValues(simple.ci, [1, 5])
  assert.ok(simple.simulated.every((v) => [1, 3, 5].includes(v)))
})

test('permutation uses exchangeable labels and counts ties in its Monte Carlo p-value', () => {
  const options = { y: [1, 1, 3, 3], x: ['a', 'a', 'b', 'b'], reps: 5000 }
  const result = infer('permutation', options)
  assert.equal(result.estimate, -2)
  assert.equal(result.extreme, result.simulated.filter((v) => Math.abs(v) >= 2).length)
  close(result.pValue, (result.extreme + 1) / 5001)
  assert.ok(Math.abs(result.pValue - 1 / 3) < 0.03)
  assert.deepEqual(result.simulated, infer('permutation', options).simulated)
  const greater = infer('permutation', { ...options, alternative: 'greater' })
  assert.equal(greater.pValue, 1)
})

test('invalid inputs fail with informative messages', () => {
  assert.throws(() => infer('oneT', { y: [1] }), /at least two/)
  assert.throws(() => infer('oneT', { y: [1, 1] }), /variation/)
  assert.throws(() => infer('oneT', { y: [0.1, 0.1, 0.1] }), /variation/)
  assert.throws(() => infer('correlation', { y: [2, 1, 4], x: [0.1, 0.1, 0.1] }), /vary/)
  assert.throws(() => infer('oneT', { y: [1, null] }), /numeric columns/)
  assert.throws(() => infer('oneZ', { y, sigma: 0 }), /standard deviation/)
  assert.throws(() => infer('pairedT', { y, x: [1] }), /aligned/)
  assert.throws(() => infer('twoT', { y, x: three }), /exactly two/)
  assert.throws(() => infer('oneProp', { y: events, nullValue: 1 }), /proportion/)
  assert.throws(() => infer('gof', { y: events, probabilities: [0.1, 0.2] }), /sum to 1/)
  assert.throws(() => infer('regression', { y, predictors: [x, x.map((v) => 2 * v + 1)] }), /redundant/)
  assert.throws(() => infer('bootstrap', { y, reps: 0 }), /repetitions/)
  assert.throws(() => infer('correlation', { y, x, confidence: 95 }), /confidence/)
})
