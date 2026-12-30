import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseCSV } from '../src/data.js'
import { summary } from '../src/analysis.js'
import { aliasFor, calculate, evaluateFormula, summariesIn } from '../src/formula.js'
import { formulaColumn } from '../src/column.js'
import { moments } from '../src/sample.js'

const penguins = parseCSV(readFileSync(new URL('../src/penguins.csv', import.meta.url), 'utf8'))
const data = parseCSV('Bill length (mm),Depth,Species\n2,1,A\n4,,B\n8,3,A\n0,2,B')
const run = (text, d = data) => evaluateFormula(d, text)
const first = (text, d = data) => run(text, d).values[0]
const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps, a + ' ≠ ' + b)

test('operators follow the usual precedence and associativity', () => {
  close(first('depth * 0 + 2+3*4^2'), 50)
  close(first('depth * 0 - 2^2'), -4)
  close(first('depth * 0 + 2^3^2'), 512)
  close(first('depth * 0 + (1+2)*3'), 9)
  close(first('depth * 0 + 2^-1'), 0.5)
  close(first('depth ** 2 − 1 × 3'), -2)
  close(first('2 * depth - bill_length_mm'), 0)
})

test('aliases, exact names and backtick names reach the same column', () => {
  assert.equal(aliasFor('Bill length (mm)'), 'bill_length_mm')
  assert.deepEqual(run('bill_length_mm').values, [2, 4, 8, 0])
  assert.deepEqual(run('`Bill length (mm)`').values, [2, 4, 8, 0])
  assert.deepEqual(run('Depth + 0').values, [1, null, 3, 2])
  assert.deepEqual(run('DEPTH').values, [1, null, 3, 2])
})

test('mistakes give readable errors', () => {
  const twins = parseCSV('Size (cm),Size cm\n1,2')
  assert.throws(() => run('size_cm', twins), /backticks/)
  close(first('`Size cm` * 2', twins), 4)
  assert.throws(() => run('bill_width'), /Unknown variable ‘bill_width’ at character 1/)
  assert.throws(() => run('species + 1'), /‘Species’ is categorical/)
  assert.throws(() => run('depth + 1)'), /Unexpected ‘\)’ at character 10/)
  assert.throws(() => run('(depth + 1'), /closing ‘\)’/)
  assert.throws(() => run('depth +'), /ends unexpectedly/)
  assert.throws(() => run('   '), /Enter a formula/)
  assert.throws(() => run('2 + 3'), /at least one variable/)
  assert.throws(() => run('foo(depth)'), /Unknown function ‘foo’/)
  assert.throws(() => run('`Depth'), /Close the backtick/)
  assert.throws(() => run('log(depth, 2)'), /one argument/)
})

test('functions, constants and undefined results', () => {
  const d = parseCSV('X\n4\n0\n-1\n')
  close(first('log(x)', d), Math.log(4))
  close(first('ln(x)', d), Math.log(4))
  close(first('log10(x * 25)', d), 2)
  close(first('exp(x)', d), Math.exp(4))
  close(first('sqrt(x)', d), 2)
  close(run('abs(x)', d).values[2], 1)
  close(first('x * pi', d), 4 * Math.PI)
  assert.deepEqual(run('log(x)', d), { values: [Math.log(4), null, null], missing: 0, invalid: 2 })
  assert.deepEqual(run('sqrt(x)', d), { values: [2, 0, null], missing: 0, invalid: 1 })
  assert.equal(run('1 / x', d).invalid, 1)
  assert.deepEqual(run('depth + 1'), { values: [2, null, 4, 3], missing: 1, invalid: 0 })
})

test('summaries use every defined row and act as constants', () => {
  const { mean, sd } = moments(penguins.rows.map((r) => r[5]).filter((v) => v != null))
  const standardized = penguins.rows.map((r) => (r[5] == null ? null : (r[5] - mean) / sd))
  const formula = run('(body_mass_g - mean(body_mass_g)) / sd(body_mass_g)', penguins).values
  formula.forEach((v, i) => (v == null ? assert.equal(standardized[i], null) : close(v, standardized[i], 1e-9)))

  assert.deepEqual(run('mean(depth)').values, [2, 2, 2, 2])
  close(first('mean((depth - mean(depth))^2)'), 2 / 3)
  close(first('mean(log(bill_length_mm))'), (Math.log(2) + Math.log(4) + Math.log(8)) / 3)
  assert.throws(() => run('sd(x)', parseCSV('X\n1\n')), /at least 2 values/)

  const stats = summary(penguins.rows.map((r) => r[2]).filter((v) => v != null))
  close(first('median(bill_length_mm)', penguins), stats.median)
  close(first('quantile(bill_length_mm, 0.25)', penguins), stats.q1)
  close(first('quantile(bill_length_mm, 1 - 0.25)', penguins), stats.q3)
  close(first('min(bill_length_mm)', penguins), stats.min)
  close(first('max(bill_length_mm)', penguins), stats.max)
  close(first('quantile(bill_length_mm, 0)', penguins), stats.min)
  close(first('quantile(bill_length_mm, 1)', penguins), stats.max)
  assert.throws(() => run('quantile(depth, 1.5)'), /between 0 and 1/)
  assert.throws(() => run('quantile(depth, depth)'), /cannot depend on a row/)
  assert.throws(() => run('quantile(depth)'), /quantile\(expression, q\)/)
  assert.throws(() => run('mean(depth, 2)'), /one argument/)
})

test('count, sum, var and iqr use only nonmissing values', () => {
  const value = (text, d = data, rows) => calculate(d, text, rows).value
  const lengths = penguins.rows.map((r) => r[2]).filter((v) => v != null)
  const stats = summary(lengths)
  assert.ok(lengths.length < penguins.rows.length)
  assert.equal(value('count(bill_length_mm)', penguins), lengths.length)
  close(value('sum(bill_length_mm) / count(bill_length_mm)', penguins), stats.mean, 1e-9)
  close(value('var(bill_length_mm)', penguins), stats.sd ** 2, 1e-9)
  close(value('iqr(bill_length_mm)', penguins), stats.iqr)

  assert.equal(value('count(depth)'), 3)
  assert.equal(value('sum(depth)'), 6)
  assert.equal(value('count(log(bill_length_mm))'), 3)
  assert.equal(value('sum(species == "A")'), 2)
  assert.deepEqual(run('count(depth)').values, [3, 3, 3, 3])
  assert.deepEqual(summariesIn(data.columns, 'depth / sum(depth)'), ['sum'])

  // Categorical variables can be counted but not added.
  const d = parseCSV('Species,Mass\nA,1\n,2\nB,3')
  assert.equal(value('count(species)', d), 2)
  assert.throws(() => value('sum(species)', d), /‘Species’ is categorical/)
  assert.throws(() => value('count("A")', d), /Text in quotes/)

  // No values gives zero, but a variance still needs two.
  assert.equal(value('count(depth)', data, [1]), 0)
  assert.equal(value('sum(depth)', data, []), 0)
  assert.throws(() => value('var(depth)', data, [0]), /at least 2 values/)
  assert.throws(() => value('iqr(depth)', data, []), /at least one value/)
})

test('formula columns are appended without changing the source data', () => {
  const original = structuredClone(penguins)
  const { data: next, invalid } = formulaColumn(penguins, '2 * bill_depth_mm - bill_length_mm', 'Shape index')
  assert.deepEqual(penguins, original)
  assert.equal(invalid, 0)
  assert.deepEqual(next.columns.at(-1), { name: 'Shape index', type: 'number' })
  close(next.rows[0].at(-1), 2 * 18.7 - 39.1, 1e-9)
  penguins.rows.forEach((row, i) => {
    if (row[2] == null || row[3] == null) assert.equal(next.rows[i].at(-1), null)
  })
  assert.throws(() => formulaColumn(penguins, 'log(body_mass_g - 1e6)', 'x'), /every row/)
  assert.throws(() => formulaColumn(penguins, 'body_mass_g', 'species'), /already has that name/)
})

test('comparisons give 1 or 0 and bind more loosely than arithmetic', () => {
  assert.deepEqual(run('depth > 1').values, [0, null, 1, 1])
  assert.deepEqual(run('depth >= 2').values, [0, null, 1, 1])
  assert.deepEqual(run('depth < 2').values, [1, null, 0, 0])
  assert.deepEqual(run('depth <= 2').values, [1, null, 0, 1])
  assert.deepEqual(run('depth == 2').values, [0, null, 0, 1])
  assert.deepEqual(run('depth != 2').values, [1, null, 1, 0])
  assert.deepEqual(run('depth ≥ 2').values, run('depth >= 2').values)
  assert.deepEqual(run('depth ≠ 2').values, run('depth != 2').values)
  assert.deepEqual(run('2 * depth > bill_length_mm').values, [0, null, 0, 1])
  assert.deepEqual(run('(depth > 1) * (depth < 3)').values, [0, null, 0, 1])
  assert.deepEqual(run('bill_length_mm * (depth > 1)').values, [0, null, 8, 0])
  close(first('mean(bill_length_mm > 3)'), 0.5)
  assert.deepEqual(run('log(bill_length_mm) > 0'), { values: [1, 1, 1, null], missing: 0, invalid: 1 })
  assert.throws(() => run('1 < depth < 3'), /two values at a time/)
  assert.throws(() => run('depth = 2'), /Use == to test equality, at character 7/)
  assert.throws(() => run('depth ! 2'), /Unexpected ‘!’/)
})

test('categorical variables can be compared with quoted text', () => {
  const d = parseCSV('Species,Island,Mass\nAdelie,Dream,3\nGentoo,Biscoe,5\n,Dream,4\nAdelie,Biscoe,6')
  assert.deepEqual(run('species == "Adelie"', d).values, [1, 0, null, 1])
  assert.deepEqual(run("species != 'Adelie'", d).values, [0, 1, null, 0])
  assert.deepEqual(run('species == “Adelie”', d).values, [1, 0, null, 1])
  assert.deepEqual(run('"Adelie" == species', d).values, [1, 0, null, 1])
  assert.deepEqual(run('mass * (island == "Dream")', d).values, [3, 0, 4, 0])
  assert.deepEqual(run('(species == "Adelie") * (island == "Biscoe")', d).values, [0, 0, null, 1])
  close(first('mean(species == "Adelie")', d), 2 / 3)
  assert.deepEqual(run('species == island', d).values, [0, 0, null, 0])
  assert.throws(() => run('species == "adelie"', d), /Did you mean "Adelie"\? Text comparisons match case/)
  assert.throws(() => run('species == "Emperor"', d), /does not occur in ‘Species’\. Values include "Adelie", "Gentoo"/)
  assert.throws(() => run('species == 1', d), /Put the value in quotes/)
  assert.throws(() => run('mass == "3"', d), /‘Mass’ is quantitative/)
  assert.throws(() => run('species > "Adelie"', d), /‘Species’ is categorical/)
  assert.throws(() => run('species', d), /Compare text with == or !=/)
  assert.throws(() => run('mass + "x"', d), /Text in quotes at character 8/)
  assert.throws(() => run('species == "Adelie', d), /Close the text in quotes that starts at character 12/)
  const coded = parseCSV('Code\n007\n010')
  assert.deepEqual(run('code == "007"', coded).values, [1, 0])
})

test('the calculator gives a number or a column', () => {
  assert.deepEqual(calculate(data, 'mean(depth)'), { kind: 'scalar', value: 2 })
  assert.deepEqual(calculate(data, '2 + 3'), { kind: 'scalar', value: 5 })
  assert.deepEqual(calculate(data, 'log(0)'), { kind: 'scalar', value: null })
  assert.deepEqual(calculate(data, '1 / log(bill_length_mm / bill_length_mm)').invalid, 4)
  assert.deepEqual(calculate(data, 'depth - mean(depth)'), {
    kind: 'column',
    values: [-1, null, 1, 0],
    missing: 1,
    invalid: 0,
  })
  assert.throws(() => calculate(data, ''), /Enter a formula/)
  assert.throws(() => calculate(data, 'species'), /Compare text with == or !=/)
})

test('the calculator uses only the filtered rows', () => {
  assert.equal(calculate(data, 'mean(bill_length_mm)', [0, 2]).value, 5)
  assert.deepEqual(calculate(data, 'bill_length_mm - mean(bill_length_mm)', [0, 2]).values, [-3, 3])
  // B exists in the dataset, so hiding it gives zero rather than a typo error.
  assert.equal(calculate(data, 'mean(species == "B")', [0, 2]).value, 0)
  assert.throws(() => calculate(data, 'mean(species == "C")', [0, 2]), /does not occur/)
  assert.throws(() => calculate(data, 'mean(depth)', []), /at least one value/)
  assert.deepEqual(calculate(data, 'depth + 1', []).values, [])
})

test('only formulas with a summary depend on the filters', () => {
  const names = (text) => summariesIn(data.columns, text)
  assert.deepEqual(names('log(depth) + exp(depth) * (species == "A")'), [])
  assert.deepEqual(names('log(depth) - mean(log(depth))'), ['mean'])
  assert.deepEqual(names('-(depth - min(depth)) / (max(depth) - min(depth))'), ['min', 'max'])
  assert.deepEqual(names('sqrt(depth > quantile(depth, mean(depth > 1)))'), ['quantile', 'mean'])
  assert.deepEqual(names('mean(depth'), [])
})

test('a column with filters applied matches the calculator and leaves hidden rows blank', () => {
  const adelie = penguins.rows.flatMap((row, i) => (row[0] === 'Adelie' ? [i] : []))
  const text = 'bill_length_mm - mean(bill_length_mm)'
  const preview = calculate(penguins, text, adelie)
  const { data: next, missing } = formulaColumn(penguins, text, 'Centered', adelie)
  const saved = next.rows.map((row) => row.at(-1))
  assert.deepEqual(adelie.map((i) => saved[i]), preview.values)
  assert.equal(missing, preview.missing)
  close(moments(preview.values.filter((v) => v != null)).mean, 0, 1e-9)
  const shown = new Set(adelie)
  saved.forEach((v, i) => shown.has(i) || assert.equal(v, null))
  assert.throws(() => formulaColumn(data, 'log(depth - 1)', 'x', [0]), /every row/)
})

test('sd and var take an optional ddof, which defaults to the sample version', () => {
  const box = parseCSV('Ticket\n' + '10\n'.repeat(18) + '-10\n'.repeat(20), 'Roulette')
  const value = (text) => calculate(box, text).value
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' is not ' + b)
  close(value('sd(ticket, ddof=0)'), Math.sqrt(100 - (20 / 38) ** 2))
  close(value('sd(ticket, ddof=0)'), value('sqrt(mean((ticket - mean(ticket))^2))'))
  close(value('sd(ticket)'), value('sd(ticket, ddof=1)'))
  close(value('sd(ticket, DDOF = 2)'), value('sqrt(sum((ticket - mean(ticket))^2) / (count(ticket) - 2))'))
  close(value('var(ticket, ddof=0)'), value('sd(ticket, ddof=0)^2'))
  // Both versions in one formula stay separate.
  close(value('sd(ticket, ddof=0) / sd(ticket)'), Math.sqrt(37 / 38))
  close(value('sqrt(20) * sd(ticket, ddof=0)'), 44.6593756539)
  const z = evaluateFormula(box, '(ticket - mean(ticket)) / sd(ticket, ddof=0)').values
  close(z.reduce((a, b) => a + b * b, 0) / z.length, 1)

  const one = parseCSV('X\n5\n')
  assert.equal(calculate(one, 'sd(x, ddof=0)').value, 0)
  assert.throws(() => calculate(one, 'sd(x)'), /at least 2 values/)
  assert.throws(() => value('sd(ticket, 0)'), /ddof=0/)
  assert.throws(() => value('sd(ticket, ddof=0.5)'), /whole number/)
  assert.throws(() => value('sd(ticket, ddof=-1)'), /whole number/)
  assert.throws(() => value('sd(ticket, ddof=)'), /whole number/)
  assert.throws(() => value('mean(ticket, ddof=0)'), /Only sd\(\) and var\(\)/)
  assert.throws(() => value('sqrt(ticket, ddof=0)'), /one argument/)
  assert.throws(() => value('sd(ticket = 10)'), /Use == to test equality/)
  assert.throws(() => value('sd(ticket, ddof=0, 1)'), /closing|Unexpected/)
})
