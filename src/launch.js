import { fetchCSV, importGoogleSheet } from './data.js'

// A link can open a dataset: ?data=<CSV or Google Sheets URL>&name=<tab name>.
export function launchRequest({ search, hash }) {
  const params = new URLSearchParams(search)
  let source = params.get('data')?.trim()
  if (!source) return null
  // An unencoded sheet link leaves its tab, such as #gid=12, on the page address.
  if (!source.includes('#')) source += hash
  return { source, name: params.get('name')?.trim() ?? '' }
}

function fileName({ pathname }) {
  const file = pathname.split('/').pop()
  let name = file
  try {
    name = decodeURIComponent(file)
  } catch {
    // Keep a file name that is not valid percent-encoding as written.
  }
  return name.replace(/\.[^.]+$/, '') || 'Untitled'
}

async function read(source, { signal, loadPenguins }) {
  if (/^penguins(#|$)/i.test(source)) return loadPenguins()
  let url
  try {
    url = new URL(source)
  } catch {
    // Reported below with other unsupported addresses.
  }
  if (!url || !/^https?:$/.test(url.protocol)) {
    throw new Error(
      'The data address in this link is not valid. It should be a full web address beginning with https://.',
    )
  }
  if (url.hostname === 'docs.google.com') return importGoogleSheet(source, { signal })
  return fetchCSV(url.href, fileName(url), {
    signal,
    message: `Could not read the dataset from ${url.host}. Check that the file is public and that the site allows other pages to read it, or download the file and open it here.`,
  })
}

export async function loadLaunch({ source, name }, options) {
  const data = await read(source, options)
  return name ? { ...data, name } : data
}
