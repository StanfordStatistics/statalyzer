import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, analyzeWorkspace, filterIndices } from '../src/analysis.js'
import { plotFor, studyFor } from '../src/axes.js'
import { parseCSV } from '../src/data.js'
import { facetPlotData, plotData } from '../src/plotData.js'
import { panelTraces } from '../src/plotlyTraces.js'
import { color } from '../src/plotlyTheme.js'

const data = parseCSV(`Before,After,Group,Outcome,Site
0,40,C,no,South
1,4,A,yes,West
2,3,B,yes,West
3,5,A,no,North
4,8,A,no,South
6,11,B,no,West
7,16,B,yes,North`)
const kept = filterIndices(data, [{ index: 0, op: 'gt', value: 0 }])
const styles = { color: 2, shape: 4, size: 1 }

function prepare(x, y, type, method, extras = {}, run = analyze) {
  const initial = plotFor(data, { x, y })
  const c = method ? studyFor(data, initial, method) : initial
  const a = run(data, { ...c, bins: 3, reps: 100, ...extras }, kept)
  assert.ifError(a.error)
  const d = plotData(a, type)
  return {
    a,
    d,
    width: 560,
    height: 280,
    xRange: d.xDomain ?? [-0.5, d.labels.length - 0.5],
    yRange: d.yDomain ?? [(d.horizontal ? d.labels.length : d.rowLabels.length) - 0.5, -0.5],
  }
}

function render(options) {
  const panel = panelTraces(options)
  assert.deepEqual(JSON.parse(JSON.stringify(panel)), panel)
  return panel
}

test('scatter markers keep original row numbers, encoded styles and selected rows in each facet', () => {
  const opts = prepare(0, 1, 'Scatterplot', null, styles)
  const d = facetPlotData(opts.a, opts.d, [2, 3, 4])
  const {
    data: [points, selected],
    shapes,
  } = render({ ...opts, d, focusRow: 4 })
  assert.equal(shapes.length, 0)
  assert.deepEqual(points.customdata, [3, 5])
  assert.deepEqual(points.x, [3, 6])
  assert.deepEqual(points.y, [5, 11])
  assert.deepEqual(points.marker.color, [color(0), color(1)])
  assert.deepEqual(points.marker.symbol, ['circle', 'triangle-up'])
  assert.ok(points.marker.size[0] < points.marker.size[1])
  assert.deepEqual(selected.customdata, [4])
  assert.equal(selected.marker.line.width, 2.5)
})

test('the scatterplot only marks selected means, using each facet’s complete pairs', () => {
  const opts = prepare(0, 1, 'Scatterplot')
  for (const d of [opts.d, facetPlotData(opts.a, opts.d, [1, 3])]) {
    const [x, y] = d.center
    assert.deepEqual(render({ ...opts, d, guide: null }).shapes, [])
    const xOnly = render({ ...opts, d, guide: 'meanX' })
    const yOnly = render({ ...opts, d, guide: 'meanY' })
    assert.deepEqual(
      xOnly.shapes.map((s) => [s.x0, s.x1]),
      [[x, x]],
    )
    assert.deepEqual(
      yOnly.shapes.map((s) => [s.y0, s.y1]),
      [[y, y]],
    )
    assert.equal(xOnly.data.length, 1)
    assert.equal(yOnly.data.length, 1)
    const both = render({ ...opts, d, guide: 'center' })
    assert.deepEqual(both.shapes, [...yOnly.shapes, ...xOnly.shapes])
    assert.equal(both.data[0].marker.symbol, 'diamond')
  }
})

test('regression bands use the pooled fit, with panel-specific centers and diagnostic reference lines', () => {
  const opts = prepare(0, 1, 'Scatterplot', 'regression', { line: true, band: true })
  const local = facetPlotData(opts.a, opts.d, [2, 3, 4])
  assert.deepEqual(render({ ...opts, d: local }).data[0], render(opts).data[0])
  const { data: traces, shapes } = render(opts)
  assert.equal(traces[0].fill, 'toself')
  assert.equal(shapes[0].y0, opts.a.fit.intercept + opts.a.fit.slope * opts.xRange[0])
  assert.equal(render({ ...prepare(0, 1, 'Scatterplot'), guide: 'center' }).shapes.length, 2)
  for (const type of ['Residual plot', 'Fitted vs. observed']) {
    const config = prepare(0, 1, type, 'regression')
    const {
      shapes: [reference],
      data: [points],
    } = render(config)
    assert.deepEqual(points.x, config.a.fit.fitted)
    assert.equal(reference.y1, type === 'Residual plot' ? 0 : reference.x1)
  }
})

test('overlaid histograms use common bins, including the upper endpoint, in either orientation', () => {
  for (const horizontal of [false, true]) {
    const opts = prepare(horizontal ? -1 : 0, horizontal ? 0 : -1, 'Histogram', null, styles)
    const {
      data: traces,
      shapes: [line],
    } = render({ ...opts, guide: 'mean' })
    const along = horizontal ? 'y' : 'x',
      count = horizontal ? 'x' : 'y'
    assert.deepEqual(Object.keys(opts.d.scales), ['color'])
    assert.deepEqual(
      traces.map((t) => t.type),
      ['bar', 'bar'],
    )
    assert.deepEqual(
      traces.map((t) => t.name),
      ['A', 'B'],
    )
    assert.deepEqual(
      traces.map((t) => t[count]),
      [
        [1, 2, 0],
        [1, 0, 2],
      ],
    )
    assert.deepEqual(traces[0][along], traces[1][along])
    assert.equal(traces[0].width, traces[1].width)
    assert.equal(line[along + '0'], opts.d.stats.mean)
    for (const t of traces) {
      assert.equal(t.orientation, horizontal ? 'h' : 'v')
      assert.ok(t.opacity > 0 && t.opacity < 1)
    }
    const panel = facetPlotData(opts.a, opts.d, [0, 2, 3])
    assert.deepEqual(
      render({ ...opts, d: panel }).data.map((t) => t[count]),
      [
        [1, 2, 0],
        [0, 0, 0],
      ],
    )
    const focused = render({ ...opts, focusRow: 6 })
    assert.equal(focused.shapes[0][count + '1'], 2)
  }
})

test('grouped bars show counts and conditional percentages with stable empty slots', () => {
  for (const horizontal of [false, true]) {
    for (const type of ['Bar chart', 'Relative frequency']) {
      const opts = prepare(
        horizontal ? -1 : 3,
        horizontal ? 3 : -1,
        type,
        null,
        { color: 2 },
        analyzeWorkspace,
      )
      const count = horizontal ? 'x' : 'y',
        along = horizontal ? 'y' : 'x'
      const { data: traces } = render({ ...opts, focusRow: 1 })
      assert.deepEqual(
        traces.map((t) => t.type),
        ['bar', 'bar'],
      )
      assert.deepEqual(
        traces.map((t) => t.name),
        ['A', 'B'],
      )
      assert.deepEqual(
        traces.map((t) => t[along]),
        [
          [0, 1],
          [0, 1],
        ],
      )
      assert.deepEqual(
        traces.map((t) => t.marker.color),
        [color(0), color(1)],
      )
      assert.deepEqual(traces[0].marker.line.width, [2, 0])
      const n = type === 'Bar chart' ? 1 : 100 / 3
      assert.deepEqual(
        traces.map((t) => t[count]),
        [
          [n, 2 * n],
          [2 * n, n],
        ],
      )
      const d = facetPlotData(opts.a, opts.d, [0, 1, 2, 3])
      const local = render({ ...opts, d }).data
      assert.deepEqual(
        local.map((t) => t[count]),
        [
          [n, 2 * n],
          [type === 'Bar chart' ? 1 : 100, 0],
        ],
      )
    }
  }
})

test('heatmap matrices and bar stacks match plotted frequencies, including event highlights', () => {
  const guide = { event: 'yes' }
  const heat = render({ ...prepare(2, 3, 'Heatmap'), guide })
  assert.deepEqual(heat.data[0].z, [
    [1, 2],
    [2, 1],
  ])
  assert.equal(heat.shapes.length, 2)
  const stacked = render({ ...prepare(2, 3, 'Relative frequency'), guide })
  const [bars] = stacked.data
  assert.deepEqual(bars.base, [0, bars.y[0], 0, bars.y[2]])
  assert.ok(Math.abs(bars.y[0] + bars.y[1] - 100) < 1e-10)
  assert.equal(stacked.shapes[0].line.dash, 'dash')
  const single = render(prepare(-1, 3, 'Bar chart'))
  assert.deepEqual(single.data[0].x, [3, 3])
})

test('box quartiles, group means and jittered values preserve physical measurement axes', () => {
  for (const [x, y, axis] of [
    [2, 1, 'y'],
    [1, 2, 'x'],
  ]) {
    const opts = prepare(x, y, 'Box plot')
    const { data: boxes, annotations } = render({ ...opts, guide: 'mean' })
    assert.equal(annotations.length, opts.d.samples.length)
    assert.match(annotations[0].text, /^Mean /)
    assert.deepEqual(boxes[0].q1, [opts.d.samples[0].q1])
    assert.deepEqual(boxes[0].median, [5])
    const dots = render(prepare(x, y, 'Dot plot')).data.at(-1)
    assert.deepEqual(
      dots[axis],
      dots.customdata.map((i) => data.rows[i][1]),
    )
    const means = render({ ...prepare(x, y, 'Group means'), guide: 'mean' })
    assert.deepEqual(means.data[0][axis], [opts.d.samples[0].mean])
  }
})

test('dot plots start with observations alone while box and mean charts keep their defining marks', () => {
  for (const [x, y] of [
    [-1, 1],
    [1, -1],
    [2, 1],
    [1, 2],
  ]) {
    const opts = prepare(x, y, 'Dot plot')
    const plain = render({ ...opts, guide: null })
    assert.equal(plain.data.length, 1)
    assert.equal(plain.data[0].customdata.length, kept.length)
    assert.deepEqual(plain.shapes, [])
    assert.deepEqual(plain.annotations, [])
    for (const guide of ['mean', 'median']) {
      const guided = render({ ...opts, guide })
      assert.equal(guided.shapes.length, opts.d.samples.length)
      const axis = opts.d.horizontal ? 'x' : 'y'
      assert.deepEqual(guided.data[0][axis], [opts.d.samples[0][guide]])
      assert.doesNotMatch(guided.data[0].hovertemplate, guide === 'mean' ? /Median/ : /Mean/)
    }
    const box = render(prepare(x, y, 'Box plot'))
    assert.deepEqual(box.data[0].median, [opts.d.samples[0].median])
    assert.doesNotMatch(box.data[0].hovertemplate, /Mean/)
    assert.deepEqual(box.shapes, [])
  }
  const means = prepare(2, 1, 'Group means')
  assert.deepEqual(
    render(means).data.map((trace) => trace.y[0]),
    means.d.samples.map((s) => s.mean),
  )
})

test('paired links retain breaks between pairs and simulation bars hold no row styles or indices', () => {
  const paired = render(prepare(0, 1, 'Paired values', 'pairedT'))
  assert.equal(paired.data[0].x.filter((v) => v === null).length, kept.length)
  assert.deepEqual(
    paired.data.at(-1).customdata,
    kept.flatMap((i) => [i, i]),
  )
  assert.equal(render(prepare(0, 1, 'Differences', 'pairedT')).data[0].type, 'bar')
  for (const [x, y, type, method] of [
    [0, -1, 'Bootstrap distribution', 'bootstrap'],
    [2, 1, 'Null distribution', 'permutation'],
  ]) {
    const config = prepare(x, y, type, method, styles)
    const {
      data: traces,
      shapes: [line],
    } = render({ ...config, focusRow: 2 })
    assert.equal(traces.length, 1)
    assert.equal(traces[0].customdata, undefined)
    assert.equal(line.x0, config.d.reference)
  }
})

test('template and HTML syntax in column names remains literal in hovers', () => {
  const options = prepare(0, 1, 'Scatterplot')
  options.d.xName = '<b>%{text}</b>'
  const hover = render(options).data[0].hovertemplate
  assert.ok(hover.includes('&lt;b&gt;&#37;{text}&lt;/b&gt;'))
  assert.ok(hover.includes('%{x}'))
})

test('categorical styles split selected scatter means and descriptive fits, ignoring continuous color', () => {
  const opts = prepare(0, 1, 'Scatterplot', null, { color: 0, shape: 3 }, analyzeWorkspace)
  assert.deepEqual(render(opts).shapes, [])
  const xs = render({ ...opts, guide: 'meanX' }).shapes
  const ys = render({ ...opts, guide: 'meanY' }).shapes
  assert.deepEqual(
    xs.map((line) => line.x0),
    [10 / 3, 13 / 3],
  )
  assert.deepEqual(
    ys.map((line) => line.y0),
    [23 / 3, 8],
  )
  assert.equal(xs[0].line.color, xs[1].line.color)

  const fitted = prepare(0, 1, 'Scatterplot', null, { color: 2, shape: 3, line: true }, analyzeWorkspace)
  const { shapes, data: traces } = render(fitted)
  // B/yes and A/no have two points each, the other strata are singletons.
  assert.deepEqual(
    shapes.map((s) => [s.x0, s.x1, s.line.color]),
    [
      [2, 7, color(1)],
      [3, 4, color(0)],
    ],
  )
  assert.deepEqual(traces.at(-1).customdata, kept)
})

test('histogram guides and sample plots follow categorical styles on either axis', () => {
  for (const horizontal of [true, false]) {
    const [x, y] = horizontal ? [-1, 1] : [1, -1]
    const histogram = prepare(x, y, 'Histogram', null, { color: 2 }, analyzeWorkspace)
    const axis = horizontal ? 'y0' : 'x0'
    const hist = render({ ...histogram, guide: 'median' })
    assert.deepEqual(
      hist.shapes.map((s) => [s[axis], s.line.color]),
      [
        [5, color(0)],
        [11, color(1)],
      ],
    )
    assert.deepEqual(
      hist.data.map((t) => t.marker.color),
      [color(0), color(1)],
    )

    const axes = horizontal ? [1, 2] : [2, 1]
    for (const type of ['Dot plot', 'Box plot', 'Group means']) {
      const sample = prepare(...axes, type, null, { color: 3 }, analyzeWorkspace)
      const result = render({ ...sample, guide: 'mean' })
      const key = horizontal ? 'x0' : 'y0'
      assert.deepEqual(
        result.shapes.map((s) => s[key]),
        [4, 6.5, 9.5, 11],
      )
      assert.deepEqual(result.data.at(-1).customdata.toSorted(), kept)
      if (type === 'Box plot') {
        const boxes = result.data.filter((t) => t.type === 'box')
        assert.deepEqual(
          boxes.flatMap((t) => t.median),
          [4, 6.5, 9.5, 11],
        )
      }
    }
  }
})
