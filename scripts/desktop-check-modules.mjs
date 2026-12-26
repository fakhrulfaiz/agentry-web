// Every package the shipped API imports must be in the bundle: npm does not install a missing optional peer, and the app then
// fails only when that part is used (0.8.17: chats in an isolated sandbox, "never started").
//   node scripts/desktop-check-modules.mjs <desktop/resources>
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Imported only by the server version: Postgres for channels, and S3 storage. */
const SERVER_ONLY = new Set(['@aws-sdk/client-s3', '@chat-adapter/state-pg'])
const IMPORT = /^\s*(?:import|export)\b[^"';]*?["'](@[\w.-]+\/[\w.-]+|[\w.-]+)(?:\/[\w./-]+)?["']|\bimport\(\s*["'](@[\w.-]+\/[\w.-]+|[\w.-]+)(?:\/[\w./-]+)?["']/gm

/** @param {string} resources @returns {string[]} the packages that are missing, each with the file that needs it */
export function missingModules(resources) {
  const api = join(resources, 'dsh', 'plugin', 'node_modules', '@agentry', 'api')
  // Node's own lookup from the API: its folder, then each folder above it up to DSH's.
  const places = [join(api, 'node_modules'), join(resources, 'dsh', 'plugin', 'node_modules'), join(resources, 'dsh', 'node_modules')]
  const missing = new Map()
  for (const file of readdirSync(join(api, 'lib'), { recursive: true }).map(String).filter((f) => f.endsWith('.js'))) {
    for (const [, still, later] of readFileSync(join(api, 'lib', file), 'utf8').matchAll(IMPORT)) {
      const name = still ?? later
      // Only names the API declares: bundled code has strings that look like imports.
      if (declared(api).has(name) && !SERVER_ONLY.has(name) && !places.some((p) => existsSync(join(p, name)))) missing.set(name, file)
    }
  }
  return [...missing].map(([name, file]) => `${name} (${file})`)
}

/** @param {string} resources @returns {string[]} DSH packages the API has a copy of: they hide DSH's own, in another version. */
export function secondCopies(resources) {
  const own = join(resources, 'dsh', 'plugin', 'node_modules', '@deepseek-ai')
  return existsSync(own) ? readdirSync(own) : []
}

const known = new Map()
function declared(api) {
  if (!known.has(api)) {
    const { dependencies = {}, peerDependencies = {} } = JSON.parse(readFileSync(join(api, 'package.json'), 'utf8'))
    known.set(api, new Set([...Object.keys(dependencies), ...Object.keys(peerDependencies)]))
  }
  return known.get(api)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const missing = missingModules(process.argv[2])
  if (missing.length > 0) {
    console.error(`The bundle lacks packages the API imports:\n  ${missing.join('\n  ')}`)
    process.exit(1)
  }
  const copies = secondCopies(process.argv[2])
  if (copies.length > 0) {
    console.error(`The API has its own copy of DSH packages, which must come from DSH's folder: ${copies.join(', ')}`)
    process.exit(1)
  }
  console.log('Every package the API imports is in the bundle')
}
