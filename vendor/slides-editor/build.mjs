/**
 * Builds `public/slides-editor/` from this folder: `npm install --ignore-scripts && node build.mjs`, run in here.
 * The output is committed, so the app's own install and build never need these (older) Univer packages.
 */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { patchSlidesUi } from './patch.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const modules = process.argv[2] ?? resolve(here, 'node_modules')
const { build } = await import(pathToFileURL(resolve(modules, 'esbuild/lib/main.js')))
const out = resolve(here, '../../public/slides-editor')
mkdirSync(out, { recursive: true })
const entry = resolve(modules, '@univerjs/slides-ui/lib/es/index.js')
await build({
  entryPoints: [resolve(here, 'main.js')], bundle: true, minify: true, outdir: out, nodePaths: [modules], logLevel: 'error',
  define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.woff2': 'dataurl' },
  plugins: [{ name: 'patch', setup(b) { b.onLoad({ filter: /slides-ui[\\/]lib[\\/]es[\\/]index\.js$/ }, () => ({ contents: patchSlidesUi(readFileSync(entry, 'utf8')), loader: 'js' })) } }],
})
copyFileSync(resolve(here, 'index.html'), resolve(out, 'index.html'))
