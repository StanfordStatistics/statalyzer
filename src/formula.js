import { quantileOf } from './analysis.js'
import { moments } from './sample.js'

// Formulas are parsed here rather than with eval, so a shared CSV or sheet
// can never run code. Values are computed once and saved as a fixed column.

export function aliasFor(name) {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '')
}

const functions = {
  log: Math.log,
  ln: Math.log,
  log10: Math.log10,
  exp: Math.exp,
  sqrt: Math.sqrt,
  abs: Math.abs,
}

const sorted = (values) => values.slice().sort((a, b) => a - b)
// Each summary uses only the rows where its argument is defined, so missing
// values never count. `min` is the fewest values it needs (one by default).
const summaries = {
  count: { args: 1, min: 0, text: true, compute: (v) => v.length },
  sum: { args: 1, min: 0, compute: (v) => v.reduce((a, b) => a + b, 0) },
  mean: { args: 1, compute: (v) => moments(v).mean },
  // As in NumPy, `ddof` is subtracted from n in the divisor, but the default is
  // the sample SD: ddof=0 divides by n, for a box or a whole population.
  sd: { args: 1, ddof: 1, compute: (v, q, ddof) => Math.sqrt(moments(v).ss / (v.length - ddof)) },
  var: { args: 1, ddof: 1, compute: (v, q, ddof) => moments(v).ss / (v.length - ddof) },
  min: { args: 1, compute: (v) => v.reduce((a, b) => Math.min(a, b)) },
  max: { args: 1, compute: (v) => v.reduce((a, b) => Math.max(a, b)) },
  median: { args: 1, compute: (v) => quantileOf(sorted(v), 0.5) },
  iqr: {
    args: 1,
    compute: (v) => {
      const s = sorted(v)
      return quantileOf(s, 0.75) - quantileOf(s, 0.25)
    },
  },
  quantile: { args: 2, compute: (v, q) => quantileOf(sorted(v), q) },
}

const constants = { pi: Math.PI }

export const formulaHelp = {
  functions: ['log', 'log10', 'exp', 'sqrt', 'abs'],
  comparisons: ['<', '<=', '>', '>=', '==', '!='],
  summaries: ['count', 'sum', 'mean', 'sd', 'var', 'min', 'max', 'median', 'iqr', 'quantile'],
}

const quote = (text) => '‘' + text + '’'

function tokenize(text) {
  const tokens = []
  const pattern =
    /\s+|(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([\p{L}_][\p{L}\p{N}_]*)|`([^`]*)`|"([^"]*)"|'([^']*)'|“([^”]*)”|‘([^’]*)’|(\*\*|[<>!=]=|[-+*/^(),−×<>≤≥≠])/iuy
  let i = 0
  while (i < text.length) {
    pattern.lastIndex = i
    const match = pattern.exec(text)
    if (!match) {
      // A single = only names an option, as in sd(x, ddof=0).
      const [comma, option] = tokens.slice(-2)
      if (text[i] === '=' && comma?.value === ',' && option?.type === 'name' && /^ddof$/i.test(option.value)) {
        tokens.push({ type: 'op', value: '=', at: i + 1, text: '=' })
        i++
        continue
      }
      if (text[i] === '=') throw new Error('Use == to test equality, at character ' + (i + 1) + '.')
      if ('"\'“‘'.includes(text[i]))
        throw new Error('Close the text in quotes that starts at character ' + (i + 1) + '.')
      if (text[i] === '`') throw new Error('Close the backtick name that starts at character ' + (i + 1) + '.')
      throw new Error('Unexpected ' + quote(text[i]) + ' at character ' + (i + 1) + '.')
    }
    const [whole, number, name, quoted, d, s, dq, sq, op] = match
    const literal = d ?? s ?? dq ?? sq
    const at = i + 1
    if (number !== undefined) tokens.push({ type: 'num', value: Number(number), at, text: whole })
    else if (name !== undefined) tokens.push({ type: 'name', value: name, at, text: whole })
    else if (quoted !== undefined) tokens.push({ type: 'quoted', value: quoted, at, text: whole })
    else if (literal !== undefined) tokens.push({ type: 'str', value: literal, at, text: whole })
    else if (op !== undefined) {
      const value = { '**': '^', '−': '-', '×': '*', '≤': '<=', '≥': '>=', '≠': '!=' }[op] ?? op
      tokens.push({ type: 'op', value, at, text: whole })
    }
    i += whole.length
  }
  return tokens
}

function resolver(columns) {
  const aliases = new Map()
  columns.forEach((col, i) => {
    const alias = aliasFor(col.name)
    aliases.set(alias, [...(aliases.get(alias) ?? []), i])
  })
  return (name, at, quoted) => {
    let index = columns.findIndex((col) => col.name === name)
    if (index < 0 && !quoted) {
      const matches = aliases.get(name.toLowerCase()) ?? []
      if (matches.length > 1)
        throw new Error(
          quote(name) +
            ' matches ' +
            matches.map((i) => quote(columns[i].name)).join(' and ') +
            '. Write the full name in backticks, e.g. `' +
            columns[matches[0]].name +
            '`.',
        )
      index = matches[0] ?? -1
    }
    return index
  }
}

function parse(columns, text) {
  const tokens = tokenize(text)
  if (!tokens.length) throw new Error('Enter a formula.')
  const resolve = resolver(columns)
  let pos = 0
  const peek = () => tokens[pos]
  const isOp = (value) => peek()?.type === 'op' && peek().value === value
  const fail = (token) => {
    if (!token) throw new Error('The formula ends unexpectedly.')
    throw new Error('Unexpected ' + quote(token.text) + ' at character ' + token.at + '.')
  }
  const expect = (value) => {
    if (!isOp(value)) {
      if (!peek()) throw new Error('Add a closing ' + quote(value) + '.')
      fail(peek())
    }
    pos++
  }

  // A comparison gives 1 when true and 0 when false, so mean(x > 40) is a proportion.
  const comparisons = ['<', '<=', '>', '>=', '==', '!=']
  const isComparison = () => peek()?.type === 'op' && comparisons.includes(peek().value)
  function compare() {
    const left = expr()
    if (!isComparison()) return left
    const op = tokens[pos++].value
    const node = { kind: 'bin', op, a: left, b: expr(), at: tokens[pos - 1]?.at }
    if (isComparison())
      throw new Error(
        'Compare two values at a time. Write (a < b) * (b < c) to require both, at character ' +
          peek().at +
          '.',
      )
    return node
  }
  function expr() {
    let node = term()
    while (isOp('+') || isOp('-')) {
      const op = tokens[pos++].value
      node = { kind: 'bin', op, a: node, b: term() }
    }
    return node
  }
  function term() {
    let node = unary()
    while (isOp('*') || isOp('/')) {
      const op = tokens[pos++].value
      node = { kind: 'bin', op, a: node, b: unary() }
    }
    return node
  }
  function unary() {
    if (isOp('-')) {
      pos++
      return { kind: 'neg', a: unary() }
    }
    if (isOp('+')) {
      pos++
      return unary()
    }
    return power()
  }
  function power() {
    const base = atom()
    if (!isOp('^')) return base
    pos++
    return { kind: 'bin', op: '^', a: base, b: unary() }
  }
  function args() {
    expect('(')
    const list = [compare()]
    while (isOp(',')) {
      pos++
      if (tokens[pos + 1]?.type === 'op' && tokens[pos + 1].value === '=') {
        pos += 2
        list.ddof = divisorOption()
        break
      }
      list.push(compare())
    }
    expect(')')
    return list
  }
  function divisorOption() {
    const token = peek()
    if (token?.type !== 'num' || !Number.isInteger(token.value))
      throw new Error('ddof must be a whole number, such as 0 or 1.')
    pos++
    return token.value
  }
  function atom() {
    const token = peek()
    if (!token) fail(token)
    if (token.type === 'num') {
      pos++
      return { kind: 'num', value: token.value }
    }
    if (token.type === 'str') {
      pos++
      return { kind: 'str', value: token.value, at: token.at }
    }
    if (isOp('(')) {
      pos++
      const node = compare()
      expect(')')
      return node
    }
    if (token.type === 'quoted') {
      pos++
      const index = resolve(token.value, token.at, true)
      if (index < 0) throw new Error('No variable is named ' + quote(token.value) + '.')
      return { kind: 'col', index, at: token.at }
    }
    if (token.type === 'name') {
      pos++
      const name = token.value.toLowerCase()
      const call = isOp('(')
      if (call && functions[name]) {
        const list = args()
        if (list.length !== 1 || list.ddof !== undefined)
          throw new Error(token.value + '() takes one argument.')
        return { kind: 'fn', fn: functions[name], a: list[0] }
      }
      if (call && summaries[name]) {
        const list = args()
        const { args: count, ddof } = summaries[name]
        if (list.ddof !== undefined && ddof === undefined)
          throw new Error('Only sd() and var() take ddof.')
        if (list.length !== count)
          throw new Error(
            name === 'quantile'
              ? 'Use quantile(expression, q) with q between 0 and 1.'
              : ddof !== undefined
                ? 'Use ' + name + '(x), or ' + name + '(x, ddof=0) to divide by n.'
                : name + '() takes one argument.',
          )
        if (list[1] && rowDependent(list[1]))
          throw new Error('quantile’s second argument cannot depend on a row’s values.')
        return { kind: 'summary', name, a: list[0], q: list[1], ddof: list.ddof ?? ddof }
      }
      if (call) throw new Error('Unknown function ' + quote(token.value) + ' at character ' + token.at + '.')
      const index = resolve(token.value, token.at, false)
      if (index >= 0) return { kind: 'col', index, at: token.at }
      if (constants[name] !== undefined) return { kind: 'num', value: constants[name] }
      throw new Error('Unknown variable ' + quote(token.value) + ' at character ' + token.at + '.')
    }
    fail(token)
  }

  const tree = compare()
  if (pos < tokens.length) fail(peek())
  return tree
}

// A node depends on the row if it reads a column outside a summary.
function rowDependent(node) {
  if (node.kind === 'col') return true
  if (node.kind === 'num' || node.kind === 'str' || node.kind === 'summary') return false
  return rowDependent(node.a) || (node.b ? rowDependent(node.b) : false)
}

function usesColumn(node) {
  if (node.kind === 'col') return true
  if (node.kind === 'num' || node.kind === 'str') return false
  return [node.a, node.b, node.q].some((child) => child && usesColumn(child))
}

/** Parse a formula over the given columns. Throws a readable error on failure. */
export function compileFormula(columns, text) {
  const tree = parse(columns, text)
  if (!usesColumn(tree)) throw new Error('Use at least one variable in the formula.')
  requireNumber(columns, tree)
  return tree
}

function requireNumber(columns, tree) {
  if (typeOf(columns, tree) !== 'number')
    throw new Error('Compare text with == or !=, e.g. species == "Adelie".')
}

// Text (a categorical column or a quoted value) may only be tested for equality.
function typeOf(columns, node) {
  const number = (child) => {
    if (typeOf(columns, child) === 'number') return
    if (child.kind === 'col')
      throw new Error(
        quote(columns[child.index].name) +
          ' is categorical. Compare it with text in quotes, e.g. ' +
          aliasFor(columns[child.index].name) +
          ' == "' +
          'value".',
      )
    if (child.kind === 'str')
      throw new Error(
        'Text in quotes at character ' + child.at + ' can only be compared with == or != to a categorical variable.',
      )
    throw new Error('Compare text with == or !=, e.g. species == "Adelie".')
  }
  switch (node.kind) {
    case 'num':
      return 'number'
    case 'str':
      return 'text'
    case 'col':
      return columns[node.index].type === 'number' ? 'number' : 'text'
    case 'bin': {
      if (node.op === '==' || node.op === '!=') {
        const a = typeOf(columns, node.a)
        const b = typeOf(columns, node.b)
        if (a !== b) {
          const text = a === 'text' ? node.a : node.b
          if (text.kind === 'col')
            throw new Error(
              quote(columns[text.index].name) +
                ' is categorical. Put the value in quotes, e.g. ' +
                aliasFor(columns[text.index].name) +
                ' == "value".',
            )
          const other = a === 'text' ? node.b : node.a
          throw new Error(
            other.kind === 'col'
              ? quote(columns[other.index].name) + ' is quantitative. Compare it with a number, without quotes.'
              : 'Compare text with a categorical variable, e.g. species == "Adelie".',
          )
        }
        return 'number'
      }
      number(node.a)
      number(node.b)
      return 'number'
    }
    default:
      // count(species) counts the nonmissing values of a categorical variable.
      if (node.kind === 'summary' && summaries[node.name].text && node.a.kind === 'col') return 'number'
      for (const child of [node.a, node.q]) if (child) number(child)
      return 'number'
  }
}

// A quoted value that never occurs is almost always a typo or a case mismatch.
function checkLevels(data, node) {
  if (!node || typeof node !== 'object') return
  if (node.kind === 'bin' && (node.op === '==' || node.op === '!=')) {
    const pairs = [
      [node.a, node.b],
      [node.b, node.a],
    ]
    for (const [col, str] of pairs) {
      if (col.kind !== 'col' || str.kind !== 'str') continue
      const levels = new Set()
      for (const row of data.rows) if (row[col.index] != null) levels.add(String(row[col.index]))
      if (levels.has(str.value)) continue
      const name = quote(data.columns[col.index].name)
      const close = [...levels].find((v) => v.toLowerCase() === str.value.trim().toLowerCase())
      throw new Error(
        quote(str.value) +
          ' does not occur in ' +
          name +
          '. ' +
          (close
            ? 'Did you mean "' + close + '"? Text comparisons match case exactly.'
            : 'Values include ' +
              [...levels]
                .slice(0, 5)
                .map((v) => '"' + v + '"')
                .join(', ') +
              (levels.size > 5 ? ' and ' + (levels.size - 5) + ' more.' : '.')),
      )
    }
  }
  for (const child of [node.a, node.b, node.q]) checkLevels(data, child)
}

// Returns a function giving the tree's value in a row. Summaries use only the
// rows in `indices`. Quoted values are checked against the whole dataset, so a
// category hidden by a filter counts as absent rather than misspelled.
function evaluator(data, tree, indices) {
  checkLevels(data, tree)
  const cache = new Map()
  // Return null for a missing input, otherwise a number that may be non-finite.
  function value(node, row) {
    switch (node.kind) {
      case 'num':
      case 'str':
        return node.value
      case 'col':
        return row[node.index]
      case 'summary':
        return summaryValue(node)
      case 'neg': {
        const a = value(node.a, row)
        return a == null ? null : -a
      }
      case 'fn': {
        const a = value(node.a, row)
        return a == null ? null : node.fn(a)
      }
      case 'bin': {
        const a = value(node.a, row)
        const b = value(node.b, row)
        if (a == null || b == null) return null
        if (node.op === '+') return a + b
        if (node.op === '-') return a - b
        if (node.op === '*') return a * b
        if (node.op === '/') return a / b
        if (node.op === '^') return a ** b
        if (typeof a === 'string' || typeof b === 'string')
          return +((String(a) === String(b)) === (node.op === '=='))
        // An undefined operand, such as log(0), leaves a comparison undefined too.
        if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN
        if (node.op === '<') return +(a < b)
        if (node.op === '<=') return +(a <= b)
        if (node.op === '>') return +(a > b)
        if (node.op === '>=') return +(a >= b)
        if (node.op === '==') return +(a === b)
        return +(a !== b)
      }
    }
  }
  function summaryValue(node) {
    if (cache.has(node)) return cache.get(node)
    const spec = summaries[node.name]
    const values = []
    for (const i of indices) {
      const v = value(node.a, data.rows[i])
      if (typeof v === 'string' || (v != null && Number.isFinite(v))) values.push(v)
    }
    const min = spec.min ?? (node.ddof ?? 0) + 1
    if (values.length < min)
      throw new Error(
        node.name +
          '() needs ' +
          (min > 1 ? 'at least ' + min + ' values' : 'at least one value') +
          ' where its argument is defined.',
      )
    let q
    if (node.q) {
      q = value(node.q, null)
      if (!(q >= 0 && q <= 1)) throw new Error('quantile’s second argument must be between 0 and 1.')
    }
    const result = spec.compute(values, q, node.ddof)
    cache.set(node, result)
    return result
  }
  return (row) => value(tree, row)
}

const everyRow = (data) => data.rows.map((_, i) => i)

// Missing inputs give null and undefined results (log of a nonpositive value,
// division by zero) give null too, but are counted separately to explain them.
function columnValues(data, evaluate, indices) {
  let missing = 0,
    invalid = 0
  const values = indices.map((i) => {
    const v = evaluate(data.rows[i])
    if (v == null) {
      missing++
      return null
    }
    if (!Number.isFinite(v)) {
      invalid++
      return null
    }
    return v
  })
  return { values, missing, invalid }
}

/** Evaluate a formula for a new column, with one value per row of the dataset.
 * Given `indices`, summaries use only those rows and every other row is null.
 */
export function evaluateFormula(data, text, indices) {
  const tree = compileFormula(data.columns, text)
  const used = indices ?? everyRow(data)
  const result = columnValues(data, evaluator(data, tree, used), used)
  if (!indices) return result
  const values = new Array(data.rows.length).fill(null)
  indices.forEach((i, k) => (values[i] = result.values[k]))
  return { ...result, values }
}

/** The summary functions in a formula, or none if it is incomplete. Only these
 * look across rows, so without one a filter cannot change any row's value.
 */
export function summariesIn(columns, text) {
  const names = new Set()
  function visit(node) {
    if (!node) return
    if (node.kind === 'summary') names.add(node.name)
    // Only operators and functions have child nodes under these keys.
    for (const child of [node.a, node.b, node.q]) visit(child)
  }
  try {
    visit(parse(columns, text))
  } catch {
    return []
  }
  return [...names]
}

/** Evaluate an expression without saving it. An expression that reads a column
 * outside a summary gives one value for each row in `indices`. Anything else
 * gives a single number, or null when it is undefined.
 */
export function calculate(data, text, indices = everyRow(data)) {
  const tree = parse(data.columns, text)
  requireNumber(data.columns, tree)
  const evaluate = evaluator(data, tree, indices)
  if (rowDependent(tree)) return { kind: 'column', ...columnValues(data, evaluate, indices) }
  const value = evaluate(null)
  return { kind: 'scalar', value: Number.isFinite(value) ? value : null }
}
