// Emit Python Plotly code from the same traces the browser draws. The plot
// comes first, followed by only the vectors needed to reproduce the view.
const constructors = new Map([
  ['scatter', 'Scatter'],
  ['bar', 'Bar'],
  ['heatmap', 'Heatmap'],
  ['box', 'Box'],
  ['histogram', 'Histogram'],
])
const roles = {
  x: 'X',
  y: 'Y',
  col: 'Columns',
  row: 'Rows',
  color: 'Color',
  size: 'Size',
  shape: 'Shape',
}

// User strings are literals, never identifiers. Escape visual line breaks and
// bidi overrides even in comments.
function quote(text) {
  return JSON.stringify(text).replace(
    /[\u0085\u2028-\u202e\u2066-\u2069]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
}

function block(open, close, items, indent, pack = false) {
  if (!items.length) return open + close
  const lines = []
  for (const item of items) {
    const prev = lines.at(-1)
    if (pack && prev && prev.length + item.length + indent.length < 60) {
      lines[lines.length - 1] += ', ' + item
    } else {
      lines.push(item)
    }
  }
  return open + '\n' + indent + lines.join(',\n' + indent) + '\n' + indent.slice(2) + close
}

function literal(value, pad, reference) {
  if (typeof value === 'string') return quote(value)
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (value == null || typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'None'
  }
  const indent = pad + '  '
  const array = Array.isArray(value)
  const atoms = array && value.every((v) => v === null || typeof v !== 'object')
  const open = array ? '[' : '{'
  const close = array ? ']' : '}'
  const items = array
    ? value.map((v) => literal(v, indent))
    : Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([key, v]) => {
          const arg = reference?.(key, v) ?? literal(v, indent, reference)
          return quote(key) + ': ' + arg
        })
  const flat = open + items.join(', ') + close
  if (!flat.includes('\n') && flat.length + pad.length <= 56) return flat
  return block(open, close, items, indent, atoms)
}

function titleLines(title, mappings) {
  const lines = title ? ['# ' + quote(title).slice(1, -1)] : []
  for (const [role, label] of Object.entries(roles)) {
    if (mappings[role]) lines.push('# ' + label + ' = ' + quote(mappings[role]))
  }
  return lines.join('\n')
}

// A plotted coordinate can represent a bin, a fitted value or a jittered
// position. Only give raw coordinates the corresponding worksheet name.
function vectorName(trace, key, title, mappings) {
  if (key === 'customdata') return 'row indices'
  if (key === 'text') return 'hover labels'
  if (key !== 'x' && key !== 'y') return key
  if (trace.type === 'bar') {
    const horizontal = trace.orientation === 'h'
    const histogram = title !== 'Bar chart' && title !== 'Relative frequency'
    if (key === (horizontal ? 'y' : 'x')) return histogram ? 'bin centers' : 'category positions'
    if (title?.endsWith('distribution')) return 'repetitions'
    return title === 'Relative frequency' ? 'percentages' : 'counts'
  }
  if (trace.mode?.includes('markers')) {
    if (title === 'Residual plot') return key === 'x' ? 'fitted values' : 'residuals'
    if (title === 'Fitted vs. observed' && key === 'x') return 'fitted values'
    if (!title || title === 'Scatterplot' || title === 'Fitted vs. observed') return mappings[key] || key
    return key + ' positions'
  }
  return key
}

export function plotCode({ data, layout = {}, config = {}, mappings = {}, title }) {
  const headings = titleLines(title, mappings)
  const values = new Map()
  const traces = data.map((trace) => {
    function reference(key, value) {
      if (!Array.isArray(value) || key === 'colorscale') return
      const observations =
        (key === 'x' || key === 'y') &&
        trace.mode?.includes('markers') &&
        trace.hoverinfo !== 'skip' &&
        (trace.customdata || !trace.hovertemplate)
      if (!observations && value.length < 5 && key !== 'z' && key !== 'text') return
      const label = vectorName(trace, key, title, mappings)
      const base = label.length < 128 && !label.includes('\0') ? label : key
      let name = base
      for (let i = 2; values.has(name); i++) name = base + ' ' + i
      values.set(name, value)
      return 'values[' + quote(name) + ']'
    }
    const { type, ...attrs } = trace
    const constructor = constructors.get(type)
    if (!constructor || !Object.keys(attrs).every((k) => /^[a-zA-Z]\w*$/.test(k))) {
      return 'fig.add_trace(' + literal(trace, '    ', reference) + ')'
    }
    const args = Object.entries(attrs)
      .filter(([, v]) => v !== undefined)
      .map(([key, value]) => key + '=' + (reference(key, value) ?? literal(value, '      ', reference)))
    return block('fig.add_trace(go.' + constructor + '(', '))', args, '      ')
  })

  const vectors = Array.from(values, ([name, items]) => quote(name) + ': ' + literal(items, '  '))
  const dataBlock = values.size
    ? '# Plotted values for this view\n' + block('values = {', '}', vectors, '  ') + '\n\n'
    : ''
  const arg = values.size ? 'values' : ''
  return `# Install once with python -m pip install plotly
import plotly.graph_objects as go

${headings}
def make_plot(${arg}):
    fig = go.Figure()
    ${traces.join('\n    ')}
    fig.update_layout(${literal({ template: 'none', ...layout }, '    ')})
    return fig

${dataBlock}fig = make_plot(${arg})
fig.show(config=${literal(config, '')})
`
}
