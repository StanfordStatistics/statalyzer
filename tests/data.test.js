import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCSV, toCSV, coerceValue, googleSheetCSVUrl, importGoogleSheet } from '../src/data.js'

test('loads typed rows with missing cells, scientific notation and partial records', () => {
  const csv = '\uFEFF\r\n group , age , change , flag \r\nA, 42 , -.5, yes\r\n\r\nB,NA,+4E-2,\r\nA,0'
  assert.deepEqual(parseCSV(csv, 'Survey'), {
    name: 'Survey',
    columns: [
      { name: 'group', type: 'category' },
      { name: 'age', type: 'number' },
      { name: 'change', type: 'number' },
      { name: 'flag', type: 'category' },
    ],
    rows: [
      ['A', 42, -0.5, 'yes'],
      ['B', null, 0.04, null],
      ['A', 0, null, null],
    ],
  })
})

test('handles escaped quotes, line breaks and quoted separators', () => {
  const csv = '"Last, first","Note","Score"\n "Sun, D", "Say ""hello""\ntwice" , "1.2"'
  assert.deepEqual(parseCSV(csv).rows, [['Sun, D', 'Say "hello"\ntwice', 1.2]])
})

test('detects delimiter from consistent separators outside quotes', () => {
  for (const sep of [',', '\t', ';', '|']) {
    const csv = ['"A,,|;\t"', 'B'].join(sep) + '\r' + ['abc', '2'].join(sep) + '\r'
    assert.deepEqual(parseCSV(csv).rows, [['abc', 2]])
  }
  assert.deepEqual(parseCSV('City, State;Size\nAustin;100\nParis;200').rows, [
    ['Austin', 100],
    ['Paris', 200],
  ])
})

test('resolves blank and duplicate headers, preserves missing cells and single-column rows', () => {
  const table = parseCSV(',A,A,A (2),A\nx,,n/a,NaN,NULL\n,,,,')
  assert.deepEqual(
    table.columns.map((column) => column.name),
    ['Column 1', 'A', 'A (2)', 'A (2) (2)', 'A (3)'],
  )
  assert.deepEqual(table.rows, [
    ['x', null, null, null, null],
    [null, null, null, null, null],
  ])
  assert.deepEqual(parseCSV('score\n1\n""\n2\n').rows, [[1], [null], [2]])
})

test('keeps mixed columns, leading zero codes, unsafe integers and unsupported number formats as labels', () => {
  const table = parseCSV('a,b,c,d,e,f\n01,1,2,1e500,0x10,NA\n10,none,9007199254740993,0,0,')
  assert.ok(table.columns.every((column) => column.type === 'category'))
  assert.deepEqual(table.rows[0], ['01', '1', '2', '1e500', '0x10', null])
  assert.equal(table.rows[1][2], '9007199254740993')
})

test('rejects empty data, binary files, extra fields and malformed quoting', () => {
  for (const csv of ['', '\n ', 'a,b\n\n']) assert.throws(() => parseCSV(csv), /first row/)
  assert.throws(() => parseCSV('PK\x03\x04\n123'), /UTF-8/)
  assert.throws(() => parseCSV('a,b\n1,2,3'), /Record 2/)
  assert.throws(() => parseCSV('a,b\n"x,2'), /closing quote in record 2/)
  assert.throws(() => parseCSV('a,b\n"x"z,2'), /closing quote in record 2/)
})

test('coerces edits without turning blanks into zero or silently accepting numeric prefixes', () => {
  assert.equal(coerceValue(0, 'category'), '0')
  assert.equal(coerceValue('  01 ', 'number'), 1)
  assert.equal(coerceValue('0.42e+3', 'number'), 420)
  for (const value of [null, undefined, '', ' ', 'NA', 'n/a', 'NaN', 'Null']) {
    assert.equal(coerceValue(value, 'number'), null)
  }
  for (const value of ['42kg', '0x20', '1e400', 'Infinity']) {
    assert.throws(() => coerceValue(value, 'number'), /Enter a number/)
  }
})

test('exports quoted data with a tab before formula-like labels, preserving negative numbers', () => {
  const table = parseCSV(
    '=formula,value\n"=A1, ""text""",-42\n@ref,\n＋sum,-0.2\n-x,42\n"line\nbreak",0',
  )
  const csv = toCSV(table)
  assert.equal(
    csv,
    '"\t=formula","value"\r\n"\t=A1, ""text""",-42\r\n"\t@ref",""\r\n"\t＋sum",-0.2\r\n"\t-x",42\r\n"line\nbreak",0',
  )
  assert.deepEqual(parseCSV(csv), table)
  assert.deepEqual(parseCSV(toCSV(parseCSV('x\n1\nNA'))).rows, [[1], [null]])
})

const base = 'https://docs.google.com/spreadsheets'
const link = base + '/d/ABC_a-b/edit?usp=sharing#gid=123&range=B4'

test('builds direct CSV URLs for ordinary and published sheets, preserving the active tab', () => {
  assert.equal(googleSheetCSVUrl(link), base + '/d/ABC_a-b/export?format=csv&gid=123')
  assert.equal(
    googleSheetCSVUrl(base + '/u/0/d/abc/edit?gid=42#gid=0'),
    base + '/d/abc/export?format=csv&gid=0',
  )
  assert.equal(googleSheetCSVUrl(base + '/d/abc/edit'), base + '/d/abc/export?format=csv')
  assert.equal(
    googleSheetCSVUrl(base + '/d/e/2PAC-abc/pubhtml?gid=5&single=true'),
    base + '/d/e/2PAC-abc/pub?output=csv&gid=5&single=true',
  )
  assert.equal(
    googleSheetCSVUrl(base + '/d/e/2PAC-abc/pub?output=csv'),
    base + '/d/e/2PAC-abc/pub?output=csv',
  )
})

test('rejects malformed, unrelated and lookalike URLs before any fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('Unexpected fetch')
  })
  for (const url of [
    'no link',
    'http://docs.google.com/spreadsheets/d/id',
    base + '/d/abc/edit?gid=foo',
    link.replace('com', 'com.example.org'),
    link.replace('docs.', 'name@docs.'),
    link.replace('/d/', '/forms/'),
  ]) {
    await assert.rejects(importGoogleSheet(url), /Google Sheets link|selected sheet tab/)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('reads Google CSV anonymously and uses the same parser as file import', async (t) => {
  const signal = new AbortController().signal
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('x,y\n1,a\n2,b'))
  const result = await importGoogleSheet(link, { signal })
  assert.deepEqual(result, parseCSV('x,y\n1,a\n2,b', 'Google Sheet'))
  assert.deepEqual(fetch.mock.calls[0].arguments, [
    base + '/d/ABC_a-b/export?format=csv&gid=123',
    { signal, credentials: 'omit', referrerPolicy: 'no-referrer' },
  ])
})

test('reports access errors, HTML login pages and failed downloads, preserves cancellation', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 403 }))
  await assert.rejects(importGoogleSheet(link), /download a CSV/)
  fetch.mock.mockImplementation(async () => new Response('\n<!DOCTYPE html>\n<html>'))
  await assert.rejects(importGoogleSheet(link), /public viewing/)
  fetch.mock.mockImplementation(
    async () => new Response('Login', { headers: { 'Content-Type': 'text/html' } }),
  )
  await assert.rejects(importGoogleSheet(link), /public viewing/)
  fetch.mock.mockImplementation(async () => {
    throw new TypeError('Fetch failed')
  })
  await assert.rejects(importGoogleSheet(link), /public viewing/)
  const reason = new DOMException('Canceled', 'AbortError')
  fetch.mock.mockImplementation(async () => {
    throw reason
  })
  await assert.rejects(importGoogleSheet(link), reason)
})
