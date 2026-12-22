import test from 'node:test'
import assert from 'node:assert/strict'
import { plotCode } from '../src/plotCode.js'

const example = {
  title: 'Scatterplot',
  mappings: { x: 'Length (mm)', y: 'Mass (g)', row: 'Year', color: 'Species' },
  data: [
    {
      type: 'scatter',
      mode: 'markers',
      x: [2, 4],
      y: [7, 8],
      marker: { color: ['red', 'blue'] },
      customdata: [3, 5],
    },
    { type: 'scatter', mode: 'markers', x: [8], y: [15], xaxis: 'x2', yaxis: 'y2' },
  ],
  layout: {
    width: 540,
    height: 390,
    xaxis2: { domain: [0.6, 1], anchor: 'y2' },
    yaxis2: { domain: [0, 1], anchor: 'x2' },
    shapes: [{ type: 'line', x0: 2, y0: 7, x1: 4, y1: 8 }],
    annotations: [{ text: '2008', showarrow: false }],
  },
  config: { displayModeBar: false },
}

test('the Python script uses the plotted vectors, including repeated roles on distinct axes', () => {
  const code = plotCode(example)
  assert.match(code, /import plotly\.graph_objects as go/)
  assert.equal(code.match(/fig\.add_trace\(go\.Scatter\(/g).length, 2)
  assert.ok(code.includes('x=values["Length (mm)"]'))
  assert.ok(code.includes('x=values["Length (mm) 2"]'))
  assert.ok(code.includes('customdata=[3, 5]'))
  assert.ok(code.includes('xaxis="x2"'))
  assert.ok(code.includes('"domain": [0.6, 1]'))
  assert.ok(code.includes('"showarrow": False'))
  assert.ok(code.includes('"template": "none"'))
  assert.ok(code.includes('fig.show(config={"displayModeBar": False})'))
  const values = JSON.parse(code.split('values = ')[1].split('\n\nfig =')[0])
  assert.deepEqual(values, {
    'Length (mm)': [2, 4],
    'Mass (g)': [7, 8],
    'Length (mm) 2': [8],
    'Mass (g) 2': [15],
  })
})

test('null breaks in paired lines, box summaries and heatmap matrices retain their dimensions', () => {
  const figure = {
    data: [
      { type: 'scatter', mode: 'lines', x: [0, 1, null, 0, 1], y: [3, 5, null, 1, 2] },
      { type: 'box', q1: [0], median: [2], q3: [3], lowerfence: [-1], upperfence: [6] },
      {
        type: 'heatmap',
        z: [
          [0, 1],
          [3, 7],
        ],
        colorscale: [
          [0, 'white'],
          [1, 'red'],
        ],
      },
    ],
  }
  const py = plotCode(figure)
  assert.ok(py.includes('[3, 5, None, 1, 2]'))
  assert.ok(py.includes('go.Box('))
  assert.ok(py.includes('go.Heatmap('))
  assert.ok(py.includes('[[0, 1], [3, 7]]'))
  assert.ok(py.includes('lowerfence=[-1]'))
  assert.ok(py.includes('[[0, "white"], [1, "red"]]'))
})

test('histogram scripts distinguish bin centers from counts in either orientation', () => {
  const counts = [1, 2, 4, 1, 0]
  const centers = [3.5, 4.5, 5.5, 6.5, 7.5]
  for (const h of [true, false]) {
    const figure = {
      title: 'Histogram',
      data: [
        { type: 'bar', orientation: h ? 'h' : 'v', x: h ? counts : centers, y: h ? centers : counts },
      ],
    }
    const py = plotCode(figure)
    assert.ok(py.includes((h ? 'y' : 'x') + '=values["bin centers"]'))
    assert.ok(py.includes((h ? 'x' : 'y') + '=values["counts"]'))
    assert.ok(py.includes('"bin centers": [3.5, 4.5, 5.5, 6.5, 7.5]'))
    assert.ok(py.includes('"counts": [1, 2, 4, 1, 0]'))
  }
})

test('worksheet strings stay quoted inside comments, names and values', () => {
  const label = 'β " \\ \nprint("oops")\r\u2028\u202e'
  const figure = {
    title: 'Scatterplot',
    mappings: { x: label, shape: label },
    data: [{ type: 'scatter', mode: 'markers', x: [3], y: [5], text: [label] }],
  }
  const code = plotCode(figure)
  assert.doesNotMatch(code, /\r|\u2028|\u202e|^print\("oops"\)/m)
  assert.ok(code.includes('β \\" \\\\ \\nprint(\\"oops\\")\\r\\u2028\\u202e'))
})

test('large plotted vectors follow the drawing instructions without truncation or mutation', () => {
  const x = Array.from({ length: 5000 }, (_, i) => i / 10)
  const figure = { data: [{ type: 'scatter', mode: 'markers', x, y: x.toReversed() }] }
  const saved = structuredClone(figure)
  const code = plotCode(figure)
  assert.ok(code.indexOf('make_plot') < code.indexOf('499.9'))
  assert.equal(code.match(/499\.9/g).length, 2)
  assert.ok(code.split('\n').every((line) => line.length < 88))
  assert.deepEqual(figure, saved)
})
