// Keep the normal static build. A second, single-file version also works on file://.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'

const root = 'dist'
const assets = join(root, 'assets')
const names = readdirSync(assets)
function one(ext) {
  const matches = names.filter(file => file.endsWith(ext))
  assert.equal(matches.length, 1, 'Expected a single ' + ext + ' asset')
  return matches[0]
}
const read = ext => readFileSync(join(assets, one(ext)))
let html = readFileSync(join(root, 'index.html'), 'utf8')
const css = read('.css').toString()
const logo = 'data:image/svg+xml;base64,' + read('.svg').toString('base64')
const scene = 'data:image/webp;base64,' + read('.webp').toString('base64')
const archives = names.filter(name => name.endsWith('.pmtiles'))
assert.equal(archives.length, 3, 'Expected 2.5 m and both 1 m archives')
const worker = 'data:text/javascript;base64,' + read('.mjs').toString('base64')
let js = read('.js').toString().replaceAll(one('.webp'), scene).replaceAll(one('.mjs'), worker)
  .replace(/<\/script/gi, '<\\/script')
for (const name of archives) {
  assert(js.includes(name), 'Missing reference to ' + name)
  js = js.replaceAll(name, 'data:application/octet-stream;base64,' + readFileSync(join(assets, name)).toString('base64'))
}
assert(js.includes(worker), 'MapLibre worker was not replaced')
assert(js.includes(scene), 'Satellite asset was not replaced')
assert(!css.includes('</style'))
html = html.replaceAll('./assets/' + one('.svg'), logo)
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
  .replace(/<script type="module"[^>]*><\/script>/, () => '<script type="module">' + js + '</script>')
assert(!html.includes('./assets/') && html.includes(scene) && html.includes(logo) && html.includes(css))
writeFileSync(join(root, 'kamiseya.html'), html)
writeFileSync(join(root, 'kamiseya-ai.html'), html.replace('<body>', '<body data-compare-ai>'))
console.log('Local viewers: dist/kamiseya.html, dist/kamiseya-ai.html')
