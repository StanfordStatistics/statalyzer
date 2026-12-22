import test from 'node:test'
import assert from 'node:assert/strict'
import { rRecipe } from '../src/rRecipe.js'

const scatter = {
  type: 'Scatterplot',
  x: 'X (cm)',
  y: 'Y (kg)',
  color: 'Group',
  categories: ['Group'],
  frame: {
    columns: [{ name: 'X (cm)' }, { name: 'Y (kg)' }, { name: 'Group' }],
    rows: [
      [121, 34, 'North'],
      [123, 45, 'South'],
    ],
  },
}

test('the R example reads the plot CSV and draws a ggplot2 chart without Plotly', () => {
  const script = rRecipe(scatter)
  assert.match(script, /^library\(ggplot2\)/)
  assert.match(script, /read\.csv\(\s*"plot-data\.csv",\s*check\.names = FALSE\s*\)/)
  assert.ok(script.includes('x = `X (cm)`'))
  assert.ok(script.includes('y = `Y (kg)`'))
  assert.ok(script.includes('color = Group'))
  assert.match(script, /geom_point\(/)
  assert.match(script, /^ggplot\(df, aes\(/m)
  assert.doesNotMatch(script, /print\(|p <-/)
  assert.doesNotMatch(script, /plotly|North|South|121|123|hovertemplate|traces|colClasses/i)
})

test('R protects numeric category codes and uses a single fit across an entire facet grid', () => {
  const script = rRecipe({
    ...scatter,
    line: true,
    row: 'Group',
    col: 'X (cm)',
    shape: 'Group',
    size: 'Y (kg)',
    frame: {
      ...scatter.frame,
      rows: [
        [2, 3, '001'],
        [4, 5, '002'],
      ],
    },
  })
  assert.ok(script.includes('"Group" = "character"'))
  assert.ok(script.includes('fit <- lm(df[["Y (kg)"]] ~ df[["X (cm)"]])'))
  assert.match(script, /geom_abline/)
  assert.ok(script.includes('shape = Group'))
  assert.ok(script.includes('size = `Y (kg)`'))
  assert.ok(script.includes('facet_grid(Group ~ `X (cm)`)'))
  assert.doesNotMatch(script, /plotly/i)
})

test('R only adds selected summaries to dot plots and preserves the group means chart', () => {
  const dot = { type: 'Dot plot', x: 'Group', y: 'Score' }
  assert.match(rRecipe(dot), /geom_jitter/)
  assert.doesNotMatch(rRecipe(dot), /stat_summary/)
  assert.doesNotMatch(rRecipe({ ...dot, guide: 'sd' }), /stat_summary/)
  assert.match(rRecipe({ ...dot, guide: 'mean' }), /stat_summary\(fun = mean/)
  assert.match(rRecipe({ ...dot, guide: 'median' }), /stat_summary\(fun = median/)
  assert.match(rRecipe({ ...dot, type: 'Group means' }), /stat_summary\(fun = mean/)
})

test('count and proportion charts keep the correct denominator and orientation', () => {
  const one = rRecipe({ type: 'Relative frequency', y: 'Group' })
  assert.match(one, /after_stat\(prop\)/)
  assert.match(one, /coord_flip\(/)
  const stacked = rRecipe({ type: 'Relative frequency', x: 'Group', color: 'Result', stacked: true })
  assert.match(stacked, /geom_bar\(position = "fill"\)/)
  assert.ok(stacked.includes('name = "Percent"'))
  assert.ok(stacked.includes('fill = Result'))
  assert.doesNotMatch(stacked, /coord_flip/)
  const histogram = rRecipe({ type: 'Histogram', y: 'Value', bins: 11, guide: 'median' })
  assert.match(histogram, /geom_histogram\(bins = 11\)/)
  assert.ok(histogram.includes('median(df[["Value"]])'))
  assert.match(histogram, /coord_flip/)
})

test('R quotes unusual names as strings even in heatmap count and facet expressions', () => {
  const label = 'Example`"]]); stop("oops")\nnext\u2028'
  const script = rRecipe({ type: 'Heatmap', x: label, y: 'Count', row: label, categories: [label] })
  const safe = JSON.stringify(label).replace('\u2028', '\\u2028')
  assert.ok(script.includes('x = .data[[' + safe + ']]'))
  assert.ok(script.includes('rows = vars(.data[[' + safe + ']])'))
  assert.ok(script.includes('names(df) <- c(fields, "Count_")'))
  assert.doesNotMatch(script, /^next|\u2028/m)
})

test('R protects reserved words and headers with backticks in ggplot2 expressions', () => {
  const script = rRecipe({ ...scatter, x: 'if', y: 'a`b', col: 'NA' })
  assert.ok(script.includes('x = `if`'))
  assert.ok(script.includes('y = .data[["a`b"]]'))
  assert.ok(script.includes('facet_grid(. ~ `NA`)'))
})

test('an empty facet page yields a standalone ggplot2 placeholder', () => {
  const script = rRecipe({ ...scatter, frame: { ...scatter.frame, rows: [] } })
  assert.match(script, /^ggplot\(\)/m)
  assert.doesNotMatch(script, /plotly|read\.csv/i)
})
