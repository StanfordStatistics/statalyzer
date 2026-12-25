// Escape text before embedding it in an R string.
const quote = (s) =>
  JSON.stringify(String(s).replaceAll('\0', '\uFFFD')).replace(
    /[\u0085\u2028-\u202e\u2066-\u2069]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
// Use ordinary R names in aes() and vars() where possible. Quoting keeps
// spaces, units and arbitrary worksheet text from changing the expression.
function simpleName(name) {
  return (
    /^[A-Za-z][A-Za-z0-9._]*$/.test(name) &&
    !/^(if|else|repeat|while|function|for|in|next|break|TRUE|FALSE|NULL|Inf|NaN|NA|NA_(integer|real|complex|character)_)$/.test(
      name,
    )
  )
}
function column(name) {
  if (simpleName(name)) return name
  if (/^[A-Za-z0-9 _().%-]+$/.test(name) && !name.startsWith('.')) return '`' + name + '`'
  return '.data[[' + quote(name) + ']]'
}
const vector = (name) => 'df[[' + quote(name) + ']]'

function call(name, args) {
  const flat = name + '(' + args.join(', ') + ')'
  if (!flat.includes('\n') && flat.length < 46) return flat
  return name + '(\n  ' + args.join(',\n').replaceAll('\n', '\n  ') + '\n)'
}

// read.csv normally preserves category labels. Set the type explicitly only
// when it might coerce a column of codes such as 001, 002, or TRUE, FALSE.
function readData({ frame, categories = [] }) {
  const input = ['"plot-data.csv"']
  if (!frame?.columns.every(({ name }) => simpleName(name))) input.push('check.names = FALSE')
  const asText = categories.filter((name) => {
    if (!frame) return true
    const index = frame.columns.findIndex((c) => c.name === name)
    return frame.rows.every(
      (row) => Number.isFinite(Number(row[index])) || /^(?:true|false|t|f|inf|-inf)$/i.test(row[index]),
    )
  })
  if (asText.length) {
    input.push(
      'colClasses = ' +
        call(
          'c',
          asText.map((name) => quote(name) + ' = "character"'),
        ),
    )
  }
  return 'df <- ' + call('read.csv', input)
}

export function rRecipe(recipe) {
  if (recipe.frame?.rows.length === 0) {
    return 'library(ggplot2)\n\nggplot() + labs(title = "No data on this facet page")\n'
  }
  const {
    type,
    x,
    y,
    color,
    size,
    shape,
    row,
    col,
    pair,
    horizontal,
    bins,
    guide,
    line,
    reference,
    stacked,
    groups,
    guides,
    slope,
    intercept,
  } = recipe
  const setup = ['library(ggplot2)', '', readData(recipe)]
  const layers = []
  const facets = []
  if (row) facets.push('rows = vars(' + column(row) + ')')
  if (col) facets.push('cols = vars(' + column(col) + ')')
  const aesthetics = []
  function map(role, name) {
    if (name) aesthetics.push(role + ' = ' + column(name))
  }
  const styles = Object.entries({ color, size, shape })
    .filter(([, name]) => name)
    .map(([role, name]) => role + ' = ' + column(name))
  // ggplot2 fits each panel separately. Map only discrete point aesthetics
  // to statistical layers so a continuous color scale never splits a fit.
  const lineStyles = []
  const pointStyles = []
  if (groups?.includes(color)) {
    lineStyles.push('color = ' + column(color))
    pointStyles.push('color = ' + column(color))
  }
  if (groups?.includes(shape)) {
    lineStyles.push('linetype = ' + column(shape))
    pointStyles.push('shape = ' + column(shape))
  }
  const lineAes = lineStyles.length ? [call('aes', lineStyles)] : []
  const pointAes = pointStyles.length ? [call('aes', pointStyles)] : []
  function points(geom, args = []) {
    const aes = styles.length ? [call('aes', styles)] : []
    layers.push(call(geom, [...aes, ...args]))
  }

  const distribution = [
    'Histogram',
    'Differences',
    'Null distribution',
    'Bootstrap distribution',
  ].includes(type)
  const bars = type === 'Bar chart' || type === 'Relative frequency'
  const grouped = ['Box plot', 'Dot plot', 'Group means'].includes(type)
  if (distribution || bars) {
    const name = x || y
    map('x', name)
    map('fill', color)
    if (distribution) {
      const args = ['bins = ' + (Number.isInteger(bins) ? bins : 30)]
      if (color) args.push('position = "identity"', 'alpha = 0.55')
      layers.push(call('geom_histogram', args))
      const measure =
        type === 'Histogram' && !groups && !facets.length && (guide === 'mean' || guide === 'median')
      if (measure || Number.isFinite(reference)) {
        const value = Number.isFinite(reference) ? String(reference) : guide + '(' + vector(name) + ')'
        layers.push(call('geom_vline', ['xintercept = ' + value, 'linetype = "dashed"']))
      }
    } else {
      const dodge = color && !stacked
      if (type === 'Relative frequency') {
        layers.push(
          stacked
            ? 'geom_bar(position = "fill")'
            : dodge
              ? call('geom_bar', [
                  'aes(y = after_stat(prop), group = ' + column(color) + ')',
                  'position = "dodge"',
                ])
              : 'geom_bar(aes(y = after_stat(prop), group = 1))',
        )
        layers.push(
          call('scale_y_continuous', ['name = "Percent"', 'labels = function(p) paste0(100 * p, "%")']),
        )
      } else layers.push(dodge ? 'geom_bar(position = "dodge")' : 'geom_bar()')
    }
    if (!x) layers.push('coord_flip()')
  } else if (grouped) {
    const group = horizontal ? y : x
    if (group) map('x', group)
    else aesthetics.push('x = ""')
    map('y', horizontal ? x : y)
    if (type === 'Box plot') layers.push(call('geom_boxplot', lineAes))
    if (type === 'Dot plot' || (type === 'Box plot' && styles.length))
      points('geom_jitter', ['width = 0.2', 'height = 0'])
    const measure = type === 'Group means' ? 'mean' : guide
    if (measure === 'mean' || (measure === 'median' && (type === 'Dot plot' || groups))) {
      const settings = 'fun = ' + measure + ', geom = "point", size = 3'
      layers.push(
        pointAes.length
          ? call('stat_summary', [...pointAes, settings])
          : 'stat_summary(' + settings + ')',
      )
    }
    if (horizontal) layers.push('coord_flip()')
  } else {
    map('x', x)
    map('y', y)
    if (type === 'Heatmap') {
      const fields = [...new Set([x, y, row, col].filter(Boolean))]
      let count = 'Count'
      while (fields.includes(count)) count += '_'
      setup.push(
        'fields <- ' + call('c', fields.map(quote)),
        'df <- as.data.frame(table(df[fields]))',
        'names(df) <- c(fields, ' + quote(count) + ')',
      )
      layers.push(
        'geom_tile(aes(fill = ' + column(count) + '))',
        'geom_text(aes(label = ' + column(count) + '))',
      )
    } else {
      if (pair) {
        map('group', pair)
        layers.push('geom_line()')
      }
      points('geom_point')
      if (type === 'Residual plot') layers.push('geom_hline(yintercept = 0, linetype = "dashed")')
      if (type === 'Fitted vs. observed') layers.push('geom_abline(slope = 1, intercept = 0)')
      if (type === 'Scatterplot' && !groups && !facets.length) {
        if (guide === 'center' || guide === 'meanX')
          layers.push(
            call('geom_vline', ['xintercept = mean(' + vector(x) + ')', 'linetype = "dashed"']),
          )
        if (guide === 'center' || guide === 'meanY')
          layers.push(
            call('geom_hline', ['yintercept = mean(' + vector(y) + ')', 'linetype = "dashed"']),
          )
      }
      if (type === 'Scatterplot' && line) {
        if (groups) {
          layers.push(call('geom_smooth', [...lineAes, 'method = "lm"', 'se = FALSE']))
        } else if (facets.length) {
          setup.push('fit <- lm(' + vector(y) + ' ~ ' + vector(x) + ')')
          layers.push(call('geom_abline', ['intercept = coef(fit)[1]', 'slope = coef(fit)[2]']))
        } else layers.push('geom_smooth(method = "lm", se = FALSE)')
      }
    }
  }
  if (slope) {
    const mapping = call('aes', [
      'slope = ' + column(slope),
      'intercept = ' + column(intercept),
      ...lineStyles,
    ])
    layers.push(call('geom_abline', [mapping, 'na.rm = TRUE']))
  }
  if (guides?.length) {
    const columns = (names) => 'df[' + call('c', names.map(quote)) + ']'
    const keys = [...new Set([...groups, row, col].filter(Boolean))]
    setup.push(
      'centers <- ' +
        call('aggregate', [columns(guides.map((g) => g.name)), columns(keys), guides[0].measure]),
    )
    for (const { axis, name } of guides) {
      const vertical = distribution || axis === 'x'
      const mapping = [(vertical ? 'x' : 'y') + 'intercept = ' + column(name), ...lineStyles]
      const args = [call('aes', mapping), 'data = centers']
      if (!shape) args.push('linetype = "dashed"')
      layers.push(call(vertical ? 'geom_vline' : 'geom_hline', args))
    }
  }
  for (const layer of recipe.summaries ?? []) {
    const { fields, by, edge, step, meanSd, fiveNumber, marginal } = layer
    // Histograms and strip charts are drawn upright before coord_flip().
    const axis = distribution ? 'x' : grouped ? 'y' : layer.axis
    const other = axis === 'x' ? 'y' : 'x'
    const orientation = 'orientation = ' + quote(other)
    const dataset = []
    if (fields) {
      const keep = [
        ...new Set([by, row, col, ...(groups ?? []), ...Object.values(fields)].filter(Boolean)),
      ]
      const table = (marginal ? 'summary_' : 'groups_') + layer.axis
      setup.push(table + ' <- unique(df[' + call('c', keep.map(quote)) + '])')
      dataset.push('data = ' + table, 'inherit.aes = FALSE')
    }
    function mapping(styles, upper, values = []) {
      const map = [...styles, ...values]
      if (marginal) {
        const position = step ? String(edge + (upper ? step : 0)) : '"Overall"'
        map.push(other + ' = ' + position)
      } else if (fields) map.push(other + ' = ' + (by ? column(by) : '""'))
      return map.length ? [call('aes', map)] : []
    }
    if (fiveNumber) {
      const settings = ['width = ' + (step ? +(step * 0.72).toPrecision(4) : 0.32), 'alpha = 0.45']
      if (fields) {
        const aesthetics =
          axis === 'y'
            ? ['ymin', 'lower', 'middle', 'upper', 'ymax']
            : ['xmin', 'xlower', 'xmiddle', 'xupper', 'xmax']
        const values = ['min', 'q1', 'median', 'q3', 'max'].map(
          (key, i) => aesthetics[i] + ' = ' + column(fields[key]),
        )
        layers.push(
          call('geom_boxplot', [
            ...mapping(lineStyles, false, values),
            ...dataset,
            'stat = "identity"',
            orientation,
            ...settings,
          ]),
        )
      } else {
        layers.push(
          call('geom_boxplot', [
            ...mapping(lineStyles, false),
            'coef = Inf',
            ...(marginal ? [orientation] : []),
            ...settings,
          ]),
        )
      }
    }
    if (meanSd) {
      if (fields) {
        const mean = column(fields.mean),
          sd = column(fields.sd)
        const values = [
          axis + ' = ' + mean,
          axis + 'min = ' + mean + ' - ' + sd,
          axis + 'max = ' + mean + ' + ' + sd,
        ]
        layers.push(
          call('geom_pointrange', [
            ...mapping(pointStyles, fiveNumber, values),
            ...dataset,
            orientation,
          ]),
        )
      } else {
        layers.push(
          call('stat_summary', [
            ...mapping(pointStyles, fiveNumber),
            'fun = mean',
            'fun.min = function(v) mean(v) - sd(v)',
            'fun.max = function(v) mean(v) + sd(v)',
            'geom = "pointrange"',
            ...(marginal ? [orientation] : []),
          ]),
        )
      }
    }
  }
  if (shape && recipe.frame) {
    const index = recipe.frame.columns.findIndex((c) => c.name === shape)
    const count = new Set(recipe.frame.rows.map((r) => r[index])).size
    if (count > 6) {
      layers.push('scale_shape_manual(values = rep(0:5, length.out = ' + count + '))')
      if (
        groups &&
        (line ||
          slope ||
          guides?.length ||
          type === 'Box plot' ||
          recipe.summaries?.some((s) => s.fiveNumber))
      )
        layers.push('scale_linetype_manual(values = rep(1:6, length.out = ' + count + '))')
    }
  }
  if (facets.length) {
    const [left, right] = [row, col].map((name) => (name ? column(name) : '.'))
    // Keep arbitrary worksheet text in quoted literals, even in facet expressions.
    const safeFormula = ![left, right].some((part) => part.startsWith('.data[['))
    layers.push(call('facet_grid', safeFormula ? [left + ' ~ ' + right] : facets))
  }
  const plot =
    'ggplot(df, ' + call('aes', aesthetics) + ') +\n  ' + layers.join(' +\n').replaceAll('\n', '\n  ')
  return setup.join('\n') + '\n\n' + plot + '\n'
}
