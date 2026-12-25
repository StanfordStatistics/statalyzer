// Use column names only as quoted literals. Plotly Express accepts names
// containing spaces, punctuation and units directly from the DataFrame.
const quote = (s) =>
  JSON.stringify(s).replace(
    /[\u0085\u2028-\u202e\u2066-\u2069]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )

// Keep common expressions on one line and wrap longer ones at argument
// boundaries so they fit in the code panel without horizontal scrolling.
function call(fn, args) {
  const line = fn + '(' + args.join(', ') + ')'
  if (line.length <= 46) return line
  return fn + '(\n    ' + args.join(',\n    ') + '\n)'
}

function parameters(args) {
  return Object.entries(args)
    .filter(([, v]) => v != null)
    .map(([key, value]) => key + '=' + (value === true ? 'True' : quote(value)))
}

// Plotly Express orders facets by first appearance, with row 1 at the bottom.
// Send each guide to its own panel instead of copying it across the grid.
function groupGuides(recipe, args) {
  const { x, groups = [], guides = [], row, col, slope, intercept } = recipe
  const lines = []
  const panel = []
  const labels = groups.filter((name) => name !== row && name !== col)
  const label = labels.map((name) => 'str(first[' + quote(name) + '])').join(' + " / " + ')
  if (row) {
    lines.push('rows = list(df[' + quote(row) + '].unique())[::-1]')
    panel.push('row=rows.index(first[' + quote(row) + ']) + 1')
  }
  if (col) {
    lines.push('cols = list(df[' + quote(col) + '].unique())')
    panel.push('col=cols.index(first[' + quote(col) + ']) + 1')
  }
  if (row && !col) panel.push('col=1')
  if (col && !row) panel.push('row=1')
  const keys = [...new Set([...groups, row, col].filter(Boolean))]
  lines.push('for _, group in df.groupby(' + quote(keys) + '):')
  lines.push('    first = group.iloc[0]')
  function add(text, indent = '    ') {
    lines.push(indent + text.replaceAll('\n', '\n' + indent))
  }
  for (const layer of recipe.summaries ?? []) {
    for (const statement of summaryMarks(recipe, layer, args, 'group', panel, label)) add(statement)
  }
  for (const { axis, name, measure } of guides) {
    const value = 'group[' + quote(name) + '].' + measure + '()'
    const args = [axis + '=' + value, 'line_dash="dash"', ...panel]
    if (label) args.push('annotation_text=' + label)
    add(call(axis === 'x' ? 'fig.add_vline' : 'fig.add_hline', args))
  }
  if (slope) {
    add('if pd.notna(first[' + quote(slope) + ']):')
    const domain = keys.length === groups.length ? 'group' : 'df'
    add('bounds = ' + domain + '[' + quote(x) + '].agg(["min", "max"])', '        ')
    add(
      call('fig.add_scatter', [
        'x=bounds',
        'y=first[' + quote(intercept) + '] + first[' + quote(slope) + '] * bounds',
        'mode="lines"',
        label ? 'name=' + label : 'showlegend=False',
        ...panel,
      ]),
      '        ',
    )
  }
  return lines
}

function summaryMarks(recipe, layer, args, frame = 'df', panel = [], label) {
  const { axis, meanSd, fiveNumber, marginal, by, edge, step, fields } = layer
  const other = axis === 'x' ? 'y' : 'x'
  const lines = []
  const measure = quote(recipe[axis])
  const name = label ? 'name=' + label : 'showlegend=False'
  const options = [name, ...panel]
  const vector = by && !fields
  if (fields) {
    lines.push('s = ' + frame + '.drop_duplicates(' + quote(by ? [by] : Object.values(fields)) + ')')
  } else {
    const source = by ? frame + '.groupby(' + quote(by) + ', sort=False)' : frame
    lines.push('s = ' + source + '[' + measure + '].describe()')
  }
  const describe = {
    min: 'min',
    q1: '25%',
    median: '50%',
    q3: '75%',
    max: 'max',
    mean: 'mean',
    sd: 'std',
  }
  function stat(key) {
    const value = 's[' + quote((fields ?? describe)[key]) + ']'
    return vector || fields ? value : '[' + value + ']'
  }
  // An independent perpendicular axis keeps the summary clear of the data.
  const separate = marginal && step && !panel.length
  if (separate) {
    const key = other + 'axis'
    lines.push(
      call('fig.update_layout', [
        key + '_domain=[0, 0.8]',
        key + '2=dict(domain=[0.82, 1], visible=False)',
      ]),
    )
    options.push(key + '="' + other + '2"')
  }
  function position(upper) {
    if (by) return other + (fields ? '=s[' + quote(by) + ']' : '=s.index')
    const value = !marginal
      ? args[other]
        ? 'first[' + quote(args[other]) + ']'
        : '0'
      : !step
        ? '"Overall"'
        : separate
          ? upper
            ? '1'
            : '0'
          : String(edge + (upper ? step : 0))
    return other + '=[' + value + ']'
  }
  if (fiveNumber) {
    lines.push(
      call('fig.add_box', [
        position(false),
        'orientation=' + quote(axis === 'x' ? 'h' : 'v'),
        'lowerfence=' + stat('min'),
        'q1=' + stat('q1'),
        'median=' + stat('median'),
        'q3=' + stat('q3'),
        'upperfence=' + stat('max'),
        'boxpoints=False',
        ...options,
      ]),
    )
  }
  if (meanSd) {
    lines.push(
      call('fig.add_scatter', [
        position(fiveNumber),
        axis + '=' + stat('mean'),
        'mode="markers"',
        'marker_symbol="diamond"',
        'error_' + axis + '=dict(type="data", array=' + stat('sd') + ')',
        ...options,
      ]),
    )
  }
  return lines
}

const functions = {
  Scatterplot: 'scatter',
  'Residual plot': 'scatter',
  'Fitted vs. observed': 'scatter',
  Histogram: 'histogram',
  'Bootstrap distribution': 'histogram',
  'Null distribution': 'histogram',
  Differences: 'histogram',
  'Bar chart': 'histogram',
  'Relative frequency': 'histogram',
  Heatmap: 'density_heatmap',
  'Dot plot': 'strip',
  'Box plot': 'box',
  'Group means': 'scatter',
  'Paired values': 'line',
}

function readCsv({ frame, categories }) {
  const text = []
  const categoricalAxes = []
  let keepNA = false
  frame.columns.forEach(({ name }, i) => {
    if (!categories.includes(name)) return
    // Preserve numeric identifiers, including leading zeros, and category
    // labels such as "None" that pandas might otherwise turn into missing data.
    const numeric = frame.rows.length && frame.rows.every((row) => Number.isFinite(Number(row[i])))
    if (numeric || frame.rows.every((row) => /^(true|false)$/i.test(row[i]))) text.push(name)
    if (numeric) categoricalAxes.push(name)
    if (
      frame.rows.some((row) =>
        /^(?:NA|N\/A|None|NaN|NULL|null|nan|<NA>|#N\/A|#NA|-?1\.#(?:IND|QNAN)|#N\/A N\/A|-?[Nn]a[Nn])$/.test(
          row[i],
        ),
      )
    )
      keepNA = true
  })
  const options = []
  if (text.length) options.push('dtype={' + text.map((name) => quote(name) + ': str').join(', ') + '}')
  if (keepNA) options.push('keep_default_na=False, na_values=[""]')
  return {
    categoricalAxes,
    read: call('df = pd.read_csv', ['"plot-data.csv"', ...options]),
  }
}

export function pythonRecipe(recipe) {
  const {
    type,
    x,
    y,
    color,
    size,
    shape,
    col,
    row,
    line,
    stacked,
    pair,
    bins,
    guide,
    reference,
    horizontal,
    groups,
    guides,
    slope,
  } = recipe
  const method = functions[type]
  const { read, categoricalAxes } = readCsv(recipe)
  const lines = ['import pandas as pd', 'import plotly.express as px', '', read]
  const args = { x, y }
  const after = []
  function guideLine(axis, value) {
    after.push(
      call(axis === 'x' ? 'fig.add_vline' : 'fig.add_hline', [axis + '=' + value, 'line_dash="dash"']),
    )
  }
  let table = 'df'

  const summary = type === 'Group means'
  const boxes = method === 'box' || method === 'strip'
  const categorical = { color: groups?.includes(color) ? color : undefined, symbol: shape }
  if (groups && boxes) {
    // These two Plotly Express charts support a single discrete style.
    // A joint label keeps distinct quartiles for each color/shape pair.
    const keys = groups.filter((key) => ![row, col, x, y].includes(key))
    let key = keys[0]
    if (keys.length > 1) {
      key = 'Group'
      while (recipe.frame.columns.some(({ name }) => name === key)) key += '_'
      lines.push('df[' + quote(key) + '] = df[' + quote(keys) + '].apply(tuple, axis=1).astype(str)')
    }
    if (!x || !y) args[x ? 'y' : 'x'] = key
    args.color = key ?? categorical.color ?? shape
  }
  if (summary || (groups && boxes && (guide === 'mean' || guide === 'median'))) {
    const group = horizontal ? args.y : args.x
    const measurement = horizontal ? x : y
    const keys = [...new Set([group, col, row, ...(groups ?? [])].filter(Boolean))]
    const by = keys.length === 1 ? quote(keys[0]) : quote(keys)
    const measure = summary ? 'mean' : guide
    const values = measure + 's'
    lines.push(
      'groups = df.groupby(' + by + ', as_index=False, sort=False)',
      values + ' = groups[' + quote(measurement) + '].' + measure + '()',
    )
    if (summary) {
      table = values
      if (groups) Object.assign(args, categorical)
    } else {
      const marks = parameters({ ...args, ...categorical, facet_col: col, facet_row: row })
      if (!group) marks.push((horizontal ? 'y' : 'x') + '=[0] * len(' + values + ')')
      after.push(
        call('centers = px.scatter', [values, ...marks]),
        'centers.update_traces(marker_size=11, showlegend=False)',
        'fig.add_traces(centers.data)',
      )
    }
  }
  if (!summary && method === 'scatter') {
    Object.assign(args, { color, size, symbol: shape })
    if (line) {
      args.trendline = 'ols'
      if (!groups && (row || col || color || shape)) args.trendline_scope = 'overall'
    }
    if (type === 'Residual plot') guideLine('y', 0)
    if (type === 'Fitted vs. observed') {
      after.push(
        'fitted = df[' + quote(x) + ']',
        'low, high = fitted.min(), fitted.max()',
        call('fig.add_shape', ['type="line"', 'x0=low, y0=low', 'x1=high, y1=high', 'line_dash="dash"']),
      )
    }
    if (type === 'Scatterplot' && !groups && !row && !col) {
      if (guide === 'center' || guide === 'meanX') guideLine('x', 'df[' + quote(x) + '].mean()')
      if (guide === 'center' || guide === 'meanY') guideLine('y', 'df[' + quote(y) + '].mean()')
    }
  } else if (method === 'histogram') {
    if (bins) args.nbins = bins
    if (color) {
      args.color = color
      if (!stacked) args.barmode = bins || color === (x || y) ? 'overlay' : 'group'
      if (bins) args.opacity = 0.55
    }
    if (type === 'Relative frequency') args[stacked ? 'barnorm' : 'histnorm'] = 'percent'
    if (reference != null) guideLine('x', reference)
    if (type === 'Histogram' && !groups && !row && !col && (guide === 'mean' || guide === 'median'))
      guideLine(x ? 'x' : 'y', 'df[' + quote(x || y) + '].' + guide + '()')
  } else if (boxes) {
    if (!groups && method === 'strip' && color && recipe.categories.includes(color)) args.color = color
    if (method === 'box') args.points = 'all'
    if (horizontal) args.orientation = 'h'
  } else if (method === 'density_heatmap') {
    args.text_auto = true
  } else if (method === 'line') {
    Object.assign(args, { line_group: pair, color, symbol: shape, markers: true })
  }
  Object.assign(args, { facet_col: col, facet_row: row })
  if (guides?.length || slope || (recipe.summaries && (groups || row || col))) {
    after.push(...groupGuides(recipe, args))
  } else {
    for (const layer of recipe.summaries ?? []) after.push(...summaryMarks(recipe, layer, args))
  }

  for (const key of ['x', 'y']) {
    if (categoricalAxes.includes(args[key])) after.push('fig.update_' + key + 'axes(type="category")')
  }
  lines.push('', call('fig = px.' + method, [table, ...parameters(args)]), ...after, 'fig.show()', '')
  return lines.join('\n')
}
