import test from 'node:test'
import assert from 'node:assert/strict'
import { launchRequest, loadLaunch } from '../src/launch.js'

const request = (address) => launchRequest(new URL(address, 'https://example.org/statalyzer/'))
const loadPenguins = () => ({ name: 'Palmer Penguins', columns: [], rows: [] })

test('reads the dataset and tab name from the page address', () => {
  assert.equal(request('?stats=quick'), null)
  assert.equal(request('?data=&name=Empty'), null)
  assert.deepEqual(request('?data=https://a.org/x.csv&name=Exam%20scores&stats=quick'), {
    source: 'https://a.org/x.csv',
    name: 'Exam scores',
  })
  const source = 'https://a.org/x.csv?a=1&b=2+3#t'
  assert.equal(request('?data=' + encodeURIComponent(source) + '#page').source, source)
})

test('names the dataset after the file unless the link has a name', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('x,y\n1,a'))
  const load = (address) => loadLaunch(request(address), { loadPenguins })
  assert.deepEqual(await load('?data=https://a.org/d/exam.scores.csv'), {
    name: 'exam.scores',
    columns: [
      { name: 'x', type: 'number' },
      { name: 'y', type: 'category' },
    ],
    rows: [[1, 'a']],
  })
  assert.equal(fetch.mock.calls[0].arguments[0], 'https://a.org/d/exam.scores.csv')
  assert.equal(fetch.mock.calls[0].arguments[1].credentials, 'omit')
  assert.equal((await load('?data=https://a.org/x.csv&name=Midterm')).name, 'Midterm')
  assert.equal((await load('?data=https://a.org/my%2520data.csv')).name, 'my data')
  assert.equal((await load('?data=https://a.org/100%25.csv')).name, '100%')
  assert.equal((await load('?data=https://a.org/')).name, 'Untitled')
})

test('opens the sample and the selected Google Sheets tab', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('x\n1'))
  assert.equal((await loadLaunch(request('?data=Penguins'), { loadPenguins })).name, 'Palmer Penguins')
  assert.equal(fetch.mock.callCount(), 0)
  const sheet = '?data=https://docs.google.com/spreadsheets/d/abc/edit#gid=12'
  assert.equal((await loadLaunch(request(sheet), {})).name, 'Google Sheet')
  assert.equal(
    fetch.mock.calls[0].arguments[0],
    'https://docs.google.com/spreadsheets/d/abc/export?format=csv&gid=12',
  )
})

test('explains invalid addresses, unreadable files and web pages', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  for (const source of ['scores.csv', 'file:///x.csv', 'javascript:alert(1)', 'data:text/csv,x']) {
    await assert.rejects(loadLaunch({ source, name: '' }, {}), /not valid/)
  }
  assert.equal(fetch.mock.callCount(), 0)
  const blocked = { source: 'https://a.org/x.csv', name: '' }
  await assert.rejects(loadLaunch(blocked, {}), /from a\.org/)
  fetch.mock.mockImplementation(async () => new Response('', { status: 404 }))
  await assert.rejects(loadLaunch(blocked, {}), /from a\.org/)
  fetch.mock.mockImplementation(async () => new Response('<!doctype html><p>Sign in'))
  await assert.rejects(loadLaunch(blocked, {}), /from a\.org/)
})
