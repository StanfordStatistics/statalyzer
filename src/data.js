// A dataset holds column metadata and rows in source order. Missing cells are
// always null, so zero and an unobserved measurement stay distinct.
const missing = /^(?:n\/?a|nan|null)?$/i
const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

function clean(value) {
  const text = String(value ?? '').trim()
  return missing.test(text) ? null : text
}

function isNumber(text) {
  return decimal.test(text) && Number.isFinite(Number(text))
}

export function coerceValue(value, type) {
  const text = clean(value)
  if (text === null || type === 'category') return text
  if (!isNumber(text)) throw new Error('Enter a number or leave the cell blank.')
  return Number(text)
}

// Check the header and a few data records, ignoring punctuation inside quotes.
// A separator seen only in the body is not evidence of multiple columns.
function detectDelimiter(text) {
  const options = [',', '\t', ';', '|']
  const records = []
  let counts = options.map(() => 0)
  let quoted = false
  let start = 0
  for (let i = 0; i <= text.length && records.length < 8; i++) {
    const char = text[i]
    if (char === '"') quoted = !quoted
    if (quoted) continue
    if (i === text.length || char === '\r' || char === '\n') {
      if (counts.some(Boolean) || text.slice(start, i).trim()) records.push(counts)
      counts = options.map(() => 0)
      start = i + 1
    } else {
      const index = options.indexOf(char)
      if (index !== -1) counts[index]++
    }
  }
  let best = 0
  let matches = 0
  for (let i = 0; i < options.length; i++) {
    if (!records[0]?.[i]) continue
    const score = records.filter((record) => record[i] === records[0][i]).length
    if (score > matches || (score === matches && records[0][i] > records[0][best])) {
      best = i
      matches = score
    }
  }
  return options[best]
}

function readRecords(text, delimiter) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  let closed = false
  for (let i = 0; i <= text.length; i++) {
    const char = text[i] ?? '\n'
    if (quoted) {
      if (char !== '"') field += char
      else if (text[i + 1] === '"') {
        field += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (char === delimiter || char === '\n' || char === '\r') {
      // Keep explicitly empty cells, even a one-column record written as "".
      if (row.length || field.trim() || closed || char === delimiter) {
        row.push(field.trim())
        if (char !== delimiter) {
          rows.push(row)
          row = []
        }
      }
      field = ''
      closed = false
      if (char === '\r' && text[i + 1] === '\n') i++
    } else if (closed) {
      if (!/\s/.test(char)) {
        throw new Error(`Unexpected text after a closing quote in record ${rows.length + 1}.`)
      }
    } else if (char === '"' && !field.trim()) {
      quoted = true
      field = ''
    } else {
      field += char
    }
  }
  if (quoted) throw new Error(`Missing closing quote in record ${rows.length + 1}.`)
  return rows
}

function columnNames(headers) {
  const used = new Set()
  const suffixes = new Map()
  return headers.map((header, index) => {
    const base = header || `Column ${index + 1}`
    let name = base
    let n = suffixes.get(base) ?? 2
    while (used.has(name)) name = `${base} (${n++})`
    suffixes.set(base, n)
    used.add(name)
    return name
  })
}

export function parseCSV(text, name = 'Untitled') {
  if (typeof text !== 'string' || text.includes('\0') || text.startsWith('PK\x03\x04')) {
    throw new Error('Choose a plain-text CSV or TSV file saved as UTF-8.')
  }
  text = text.replace(/^\uFEFF/, '')
  const rows = readRecords(text, detectDelimiter(text))
  const headers = rows.shift()
  if (!headers || !rows.length) {
    throw new Error('Include column names in the first row and at least one data row.')
  }
  rows.forEach((row, index) => {
    if (row.length > headers.length) {
      throw new Error(
        `Record ${index + 2} has ${row.length} cells. The header has ${headers.length}. Check the separators and quotes.`,
      )
    }
    for (let i = 0; i < headers.length; i++) row[i] = clean(row[i])
  })
  const columns = columnNames(headers).map((name, i) => {
    let numeric = false
    for (const row of rows) {
      const value = row[i]
      if (value === null) continue
      // Keep identifiers such as zip codes and long account numbers intact.
      if (
        !isNumber(value) ||
        /^0\d+$/.test(value) ||
        (/^[+-]?\d+$/.test(value) && !Number.isSafeInteger(Number(value)))
      ) {
        return { name, type: 'category' }
      }
      numeric = true
    }
    if (numeric) {
      for (const row of rows) if (row[i] !== null) row[i] = Number(row[i])
    }
    return { name, type: numeric ? 'number' : 'category' }
  })
  return { name, columns, rows }
}

function csvField(value) {
  if (typeof value === 'number') return String(value)
  let text = String(value ?? '')
  // A leading tab inside the quoted field reduces the risk of spreadsheet
  // formula evaluation. The importer trims it when reading the CSV back.
  if (/^\s*[=+@＝＋－＠\t\r\n-]/.test(text)) text = '\t' + text
  return '"' + text.replaceAll('"', '""') + '"'
}

export function toCSV({ columns, rows }) {
  const lines = [columns.map((column) => csvField(column.name)).join(',')]
  for (const row of rows) lines.push(row.map(csvField).join(','))
  return lines.join('\r\n')
}

const linkError = 'Paste a Google Sheets link beginning with https://docs.google.com/spreadsheets/.'
const accessError =
  'Could not read this sheet. Check that the link allows public viewing, or download a CSV and import it here.'

export function googleSheetCSVUrl(link) {
  let source
  try {
    source = new URL(link)
  } catch {
    throw new Error(linkError)
  }
  const path =
    /^\/(?:a\/[^/]+\/)?spreadsheets\/(?:u\/\d+\/)?d\/(e\/)?([\w-]+)(?:\/(pubhtml|pub|edit|view|preview|copy|htmlview|export))?\/?$/.exec(
      source.pathname,
    )
  if (source.origin !== 'https://docs.google.com' || source.username || source.password || !path) {
    throw new Error(linkError)
  }
  // Build a new export URL for the selected tab, discarding account,
  // tracking, range and other parameters.
  const [, publishedPrefix = '', id, action] = path
  const published = publishedPrefix || action === 'pubhtml' || action === 'pub'
  const gid = new URLSearchParams(source.hash.slice(1)).get('gid') ?? source.searchParams.get('gid')
  if (gid !== null && !/^\d+$/.test(gid))
    throw new Error('Copy the link again from the selected sheet tab.')
  const endpoint = published ? 'pub?output=csv' : 'export?format=csv'
  const url = new URL(`https://docs.google.com/spreadsheets/d/${publishedPrefix}${id}/${endpoint}`)
  if (gid !== null) {
    url.searchParams.set('gid', gid)
    if (published) url.searchParams.set('single', 'true')
  }
  return url.href
}

// Download a public file without credentials. An HTML response is usually a
// login or error page. Every access problem is reported with the given message.
export async function fetchCSV(url, name, { signal, message }) {
  let text
  try {
    const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (response.ok && !/text\/html/i.test(response.headers.get('content-type'))) {
      text = await response.text()
    }
  } catch (error) {
    if (signal?.aborted || error.name === 'AbortError') throw error
    throw new Error(message)
  }
  if (text === undefined || /^\s*<(?:!doctype|html|head|body)\b/i.test(text))
    throw new Error(message)
  return parseCSV(text, name)
}

export async function importGoogleSheet(link, { signal } = {}) {
  return fetchCSV(googleSheetCSVUrl(link), 'Google Sheet', { signal, message: accessError })
}
