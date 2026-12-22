import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateProbability, distribution, probabilityPlot } from '../src/probability.js'

// Reference values from R's pnorm, pt, pchisq, pf, pbinom, ppois and their
// corresponding quantile functions.
function close(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) <= Math.abs(expected) * 1e-11,
    'Expected ' + expected + ', received ' + actual,
  )
}
function area(model, region, upper, lower) {
  return calculateProbability(model, { region, lower, upper }).probability
}
function percentile(model, percentile) {
  return calculateProbability(model, { region: 'percentile', percentile }).cutoff
}
const normal = distribution('normal', { mean: 20, sd: 4 })
const student = distribution('t', { df: 10 })
const chi = distribution('chiSquare', { df: 5 })
const f = distribution('f', { df1: 4, df2: 20 })
const binomial = distribution('binomial', { n: 10, p: 0.5 })
const poisson = distribution('poisson', { lambda: 4 })
const uniform = distribution('uniform', { min: 2, max: 12 })
const exponential = distribution('exponential', { rate: 3 })
const geometric = distribution('geometric', { p: 0.2 })

test('normal distribution converts location and scale for all four shaded regions', () => {
  close(area(normal, 'below', 26.2), 0.939429241997941)
  close(area(normal, 'above', 17), 1 - 0.2266273523768682)
  close(area(normal, 'between', 22, 11), 0.6792379886189683)
  close(area(normal, 'outside', 22, 11), 1 - 0.6792379886189683)
  close(area(normal, 'above', 60), 7.619853024160526e-24)
})

test('continuous distributions evaluate both tails and respect support', () => {
  close(area(student, 'below', -2.1), 0.03103862210110924)
  close(area(chi, 'below', 2), 0.1508549639153904)
  close(area(f, 'above', 3), 0.04320099833421409)
  close(area(distribution('chiSquare', { df: 40 }), 'below', 0.5), 2.946458104491857e-31)
  assert.equal(area(chi, 'above', -3), 1)
  assert.equal(area(f, 'below', -3), 0)
})

test('count distributions include every selected endpoint, including a singleton', () => {
  close(area(binomial, 'below', 4), 0.376953125)
  close(area(binomial, 'above', 8), 0.0546875)
  close(area(binomial, 'between', 7, 3), 0.890625)
  close(area(binomial, 'between', 5, 5), 252 / 1024)
  close(area(binomial, 'outside', 7, 3), 0.34375)
  close(area(binomial, 'outside', 3, 3), 1)
  close(area(poisson, 'below', 3), 0.433470120366709)
  close(area(poisson, 'above', 6), 0.2148696129695947)
  close(area(poisson, 'between', 6, 2), 0.7977478271537555)
  close(area(poisson, 'above', 23), 5.973330954114483e-11)
  close(area(poisson, 'between', 0, 0), Math.exp(-4))
  close(area(distribution('binomial', { n: 3, p: 1 }), 'between', 3, 3), 1)
  close(area(distribution('poisson', { lambda: 0 }), 'between', 0, 0), 1)
})

test('percentiles find the full-distribution cutoff even beyond the visible plot', () => {
  close(percentile(normal, 95), 26.579414507805886)
  close(percentile(student, 95), 1.812461122811676)
  close(percentile(student, 50), 0)
  close(percentile(chi, 95), 11.070497693516351)
  close(percentile(f, 95), 2.866081402015659)
  close(percentile(distribution('t', { df: 1 }), 97.5), 12.706204736174692)
  close(percentile(distribution('t', { df: 1 }), 2.5), -12.706204736174692)
  const smallDf = distribution('chiSquare', { df: 0.1 })
  close(smallDf.below(percentile(smallDf, 0.1)), 0.001)
})

test('count percentiles use the first count reaching the requested cumulative probability', () => {
  assert.equal(percentile(binomial, 95), 8)
  assert.equal(percentile(binomial, 37.6953125), 4)
  assert.equal(percentile(poisson, 95), 8)
  assert.equal(percentile(distribution('poisson', { lambda: 0 }), 95), 0)
})

test('uniform and exponential distributions handle their endpoints and scale', () => {
  close(area(uniform, 'between', 11, 4), 0.7)
  close(area(uniform, 'outside', 13, 2), 0)
  close(percentile(uniform, 65), 8.5)
  close(area(exponential, 'above', 1), Math.exp(-3))
  close(area(exponential, 'below', 0), 0)
  close(percentile(exponential, 50), Math.log(2) / 3)
})

test('geometric counts the successful trial as well as preceding failures', () => {
  close(area(geometric, 'between', 1, 1), 0.2)
  close(area(geometric, 'above', 5), 0.8 ** 4)
  close(percentile(geometric, 90), 11)
  close(percentile(distribution('geometric', { p: 1 }), 90), 1)
})

test('each plotted distribution has finite nonnegative relative heights', () => {
  for (const model of [
    normal,
    student,
    chi,
    f,
    binomial,
    poisson,
    uniform,
    exponential,
    geometric,
    distribution('chiSquare', { df: 1 }),
    distribution('f', { df1: 1, df2: 2 }),
    distribution('binomial', { n: 10000, p: 0.3 }),
  ]) {
    const { points } = probabilityPlot(model)
    assert.ok(points.length > 1)
    assert.ok(points.every((point) => point.height >= 0 && point.height <= 1))
    assert.equal(Math.max(...points.map((point) => point.height)), 1)
  }
})

test('validation distinguishes omitted values, invalid parameters and invalid ranges', () => {
  assert.throws(() => distribution('normal', { mean: '', sd: 1 }), /number/)
  assert.throws(() => distribution('normal', { mean: 0, sd: 0 }), /positive/)
  assert.throws(() => distribution('binomial', { n: 10, p: 1.5 }), /between 0 and 1/)
  assert.throws(() => distribution('t', { df: 0 }), /positive/)
  assert.throws(() => area(normal, 'between', 1, 2), /lower bound/)
  assert.throws(() => area(poisson, 'above', 1.5), /whole numbers/)
  assert.throws(() => percentile(normal, 100), /between 0 and 100/)
})
