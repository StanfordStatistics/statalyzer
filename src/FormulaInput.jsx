import React, { useRef } from 'react'
import { aliasFor } from './formula.js'

// Prefer a short alias when it is unambiguous and can be typed as a name.
function formulaReference(columns, index) {
  const alias = aliasFor(columns[index].name)
  const unique = columns.filter((col) => aliasFor(col.name) === alias).length === 1
  return unique && /^[\p{L}_]/u.test(alias) ? alias : '`' + columns[index].name + '`'
}

/** The formula field and its variable menu, shared by Add variable and the calculator. */
export function FormulaInput({ data, label, value, onChange, summary = false, autoFocus = false }) {
  const input = useRef(null)
  const { columns } = data
  const numeric = columns.map((col, i) => (col.type === 'number' ? i : -1)).filter((i) => i >= 0)
  const categorical = columns.map((col, i) => (col.type === 'number' ? -1 : i)).filter((i) => i >= 0)
  const name = (i) => formulaReference(columns, i)
  function placeholder() {
    if (!columns.length) return '2 + 3'
    if (!numeric.length) return (summary ? 'mean(' : '') + name(0) + ' == "…"' + (summary ? ')' : '')
    if (summary) return 'mean(' + name(numeric[0]) + ')'
    if (numeric.length > 1) return '2 * ' + name(numeric[1]) + ' - ' + name(numeric[0])
    return 'log(' + name(numeric[0]) + ')'
  }
  function insert(index) {
    // A categorical variable needs a quoted value. Leave the cursor inside the quotes.
    const text = columns[index].type !== 'number'
    const token = name(index) + (text ? ' == ""' : '')
    const start = input.current?.selectionStart ?? value.length
    const end = input.current?.selectionEnd ?? value.length
    const cursor = start + token.length - (text ? 1 : 0)
    onChange(value.slice(0, start) + token + value.slice(end))
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.setSelectionRange(cursor, cursor)
    })
  }
  return (
    <>
      <label>
        {label}
        <input
          ref={input}
          className="field ds-formula"
          value={value}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          autoFocus={autoFocus}
          placeholder={placeholder()}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <label>
        Insert variable
        <select
          className="field"
          value=""
          onChange={(e) => e.target.value !== '' && insert(+e.target.value)}
        >
          <option value="" disabled>
            Choose a variable
          </option>
          {[
            ['Quantitative', numeric],
            ['Categorical (compare with text)', categorical],
          ].map(
            ([label, list]) =>
              list.length > 0 && (
                <optgroup key={label} label={label}>
                  {list.map((i) => (
                    <option key={i} value={i}>
                      {columns[i].name} → {name(i)}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </label>
    </>
  )
}

/** `rows` describes which rows the summaries use. `children` says what is saved. */
export function FormulaHelp({ rows, children }) {
  return (
    <details className="ds-formula-help">
      <summary>Operators and functions</summary>
      <p>
        <code>+ − * / ^</code> and parentheses. <code>log</code> (natural), <code>log10</code>,{' '}
        <code>exp</code>, <code>sqrt</code>, <code>abs</code> and <code>pi</code>.
      </p>
      <p>
        <code>&lt; &lt;= &gt; &gt;= == !=</code> give 1 when true and 0 when false. For example,{' '}
        <code>mean(body_mass_g &gt; 4000)</code> is a proportion and <code>(x &gt; 1) * (x &lt; 3)</code>{' '}
        requires both.
      </p>
      <p>
        Compare a categorical variable with text in quotes using <code>==</code> or <code>!=</code>, e.g.{' '}
        <code>species == "Adelie"</code> or <code>body_mass_g * (sex == "female")</code>. Text matches
        case exactly.
      </p>
      <p>
        <code>count</code>, <code>sum</code>, <code>mean</code>, <code>sd</code>, <code>var</code>,{' '}
        <code>min</code>, <code>max</code>, <code>median</code>, <code>iqr</code> and{' '}
        <code>quantile(x, q)</code> summarize {rows}. For example, <code>(x - mean(x)) / sd(x)</code>{' '}
        standardizes <code>x</code>.
      </p>
      <p>
        <code>sd</code> and <code>var</code> divide by <i>n</i> − 1. Add <code>ddof=0</code> to divide by{' '}
        <i>n</i>: <code>sd(x, ddof=0)</code> is the SD of a box whose tickets are the values of <code>x</code>.
      </p>
      <p>
        <b>Summaries always use only the nonmissing values.</b> <code>count(x)</code> is the number of
        nonmissing values of <code>x</code>, so <code>sd(x) / sqrt(count(x))</code> is the standard error of
        its mean. To count the rows that meet a condition, use <code>sum</code>, e.g.{' '}
        <code>sum(species == "Adelie")</code>.
      </p>
      <p>
        Refer to a variable by its lowercase name with underscores or by its full name in backticks.{' '}
        {children}
      </p>
    </details>
  )
}
