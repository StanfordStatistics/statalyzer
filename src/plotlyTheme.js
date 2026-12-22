// The Plotly palette is shared by the chart, draggable style keys and generated scripts.
export const palette = [
  '#636efa',
  '#ef553b',
  '#00cc96',
  '#ab63fa',
  '#ffa15a',
  '#19d3f3',
  '#ff6692',
  '#b6e880',
  '#ff97ff',
  '#fecb52',
]
export const color = (i) => palette[i % palette.length]

// Plotly treats strings in labels and tooltips as a subset of HTML.
export const escapeText = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
