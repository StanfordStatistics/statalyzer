// Vite creates one JS bundle and one stylesheet. Inline both and their local
// assets so this copy can be opened directly on a laptop with no web server.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'

const read = (path) => readFileSync(path, 'utf8')
const uri = (path, mime) => 'data:' + mime + ';base64,' + readFileSync(path).toString('base64')
const page = read('dist/index.html')
const script = /<script type="module" crossorigin src="([^"]+)"><\/script>/
const sheet = /<link rel="stylesheet" crossorigin href="([^"]+)">/
const mark = uri('dist/mark.svg', 'image/svg+xml')
const css = read(join('dist', sheet.exec(page)[1])).replace(
  /url\(["']?(\.\/[^)"']+.woff2)["']?\)/g,
  (_, path) => 'url(' + uri(join('dist/assets', path), 'font/woff2') + ')',
)
const js = read(join('dist', script.exec(page)[1]))
  .replaceAll('./mark.svg', mark)
  .replace(/<\/script/gi, '<\\/script')
const licenses = [
  'react',
  'react-dom',
  'scheduler',
  'plotly.js-cartesian-dist-min',
  'react-icons',
  '@fontsource-variable/inter',
].map((name) => {
  const text = read('node_modules/' + name + '/LICENSE')
  return name + '\n' + (name === 'react-icons' ? text.split('---')[0] : text)
})
licenses.push(read('scripts/lucide-LICENSE.txt'))
const notices = licenses.join('\n\n').replaceAll('--', '—')
const html = page
  .replace('./mark.svg', mark)
  .replace(script, () => '<script type="module">' + js + '</script>')
  .replace(sheet, () => '<style>' + css + '</style>')
  .replace('</html>', () => '<!--\n' + notices + '\n-->\n</html>')
assert.ok(
  html.includes('data:font/woff2;base64,') &&
    !html.includes('./assets/') &&
    !html.includes('./mark.svg'),
)
writeFileSync('dist/Statalyzer.html', html)
writeFileSync('dist/Statalyzer-preview.html', html.replace('<html ', '<html data-stats="quick" '))
writeFileSync('dist/THIRD-PARTY-NOTICES.txt', notices)
console.log('Created dist/Statalyzer.html and dist/Statalyzer-preview.html')
