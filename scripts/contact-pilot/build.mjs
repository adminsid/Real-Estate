import { renderToStaticMarkup } from 'react-dom/server'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
const folder = '.scratch/contact-pilot'
await mkdir(folder, { recursive: true })
const { outputFiles } = await build({
  entryPoints: ['scripts/contact-pilot/preview.tsx'],
  bundle: true,
  jsx: 'automatic',
  write: false,
  minify: true,
  outdir: folder,
  define: { 'process.env.NODE_ENV': '"production"' },
})
const content = (ext) => outputFiles.find((file) => file.path.endsWith(ext)).text
await build({
  entryPoints: ['scripts/contact-pilot/preview.tsx'],
  platform: 'node',
  format: 'esm',
  packages: 'external',
  bundle: true,
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  outfile: folder + '/preview-render.mjs',
})
const { previewScreen, simulate } = await import('../../.scratch/contact-pilot/preview-render.mjs')
const fallback = renderToStaticMarkup(await previewScreen())
for (const expected of [
  'Avery Sample',
  'All sources',
  'Gobinda Lama',
  'Broker preview',
  'Log activity',
  'Pending disclosures',
  'Agent A',
  'Anti-discrimination',
])
  assert.ok(fallback.includes(expected), expected)
const directory = '/api/contacts/directory'
assert.deepEqual(await simulate(directory + '/sources?book=business'), [
  'Address book',
  'Google CSV',
])
assert.equal((await simulate(directory + '?book=business&source=Google+CSV')).cards.length, 1)
const open = await simulate(directory + '?book=business&view=disclosures')
assert.equal(open.cards.length, 1)
const { id } = open.cards[0]
await simulate(directory + '/log?book=business', {
  id,
  action: 'Disclosures signed',
  forms: 'both',
  detail: 'Simulated confirmation',
})
assert.equal((await simulate(directory + '?book=business&view=disclosures')).cards.length, 0)
const stale = await simulate(directory + '?book=business&view=unassigned')
assert.equal(stale.cards.length, 1)
await simulate(directory + '/transfer?book=business', { agent: 'a', records: stale.cards })
assert.equal((await simulate(directory + '?book=business&view=unassigned')).cards.length, 0)
const created = await simulate(directory + '/create?book=business', { name: 'Z Example' })
const focused = await simulate(directory + '?book=business&focus=' + created.id)
assert.deepEqual(
  focused.cards.map((c) => c.id),
  [created.id],
)
const html = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'"><title>Gobinda Lama · Address book preview</title><style>body{margin:0;background:#f6f8fb}${content('.css')}</style></head><body><div id="root">${fallback}</div><script>${content('.js').replace(/<\/script/gi, '<\\/script')}</script></body></html>`
await writeFile(folder + '/Gobinda-Contacts.html', html)
console.log('Created offline preview with synthetic contacts in ' + folder)
