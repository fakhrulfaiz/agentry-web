// Where the children's code lives. Packaged: next to the app (`resources/`, filled by scripts/desktop-assemble.sh).
// `--dev`: the same folder when it has been assembled (`desktop/resources`), otherwise the repo checkouts
// (DSH in ~/code/dsh-pinned run from source, the API repo's own `lib/`, the web app's `server.mjs --dev`).
// Override a checkout with AGENTRY_DSH_ROOT / AGENTRY_API_REPO read once by main.mjs and handed in as `opts.checkouts`.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

/** DSH's adapter for the Linux screen helper. It is no dependency of a profile's bundles, so the profile needs a link to it (children.mjs). */
export const SCREEN_ADAPTER = '@deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp'

/**
 * The plain `node.exe` the API host runs on in Windows builds (spike 2026-12-19): DSH's Windows sandbox runner needs a
 * console-subsystem Node, and `electron.exe` has none. Only win32 packaged builds ship one (`resources/node/node.exe`,
 * see scripts/desktop-assemble.sh); elsewhere the API host stays on Electron's own Node.
 * @param {string} resources
 * @param {NodeJS.Platform} [platform]
 */
export function nodeBinaryFor(resources, platform = process.platform) {
  if (platform !== 'win32') return undefined
  const file = join(resources, 'node', 'node.exe')
  return existsSync(file) ? file : undefined
}

/**
 * @param {{ resources: string, dev?: boolean, checkouts?: { dsh?: string, api?: string, web?: string }, platform?: NodeJS.Platform }} opts
 * @returns {{ source: 'packaged' | 'checkouts', guard: string,
 *   dsh: { args: string[], cwd?: string, root?: string }, apiPackage: string, webDir: string, webArgs: string[], webStandalone: boolean, nodeBinary?: string, hostedSandboxes: string }}
 */
export function resolvePaths(opts) {
  const guard = join(here, 'guard.mjs')
  const assembled = join(opts.resources, 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  if (existsSync(assembled)) {
    const nodeBinary = nodeBinaryFor(opts.resources, opts.platform)
    return {
      ...(nodeBinary ? { nodeBinary } : {}),
      source: 'packaged',
      guard,
      dsh: { args: [assembled] },
      apiPackage: join(opts.resources, 'dsh', 'plugin', 'node_modules', '@agentry', 'api'),
      screenAdapter: join(opts.resources, 'dsh', 'node_modules', ...SCREEN_ADAPTER.split('/')),
      hostedSandboxes: join(opts.resources, 'sandbox', 'src', 'main.mjs'),
      webDir: join(opts.resources, 'web'),
      webArgs: [],
      webStandalone: true,
    }
  }
  if (!opts.dev) throw new Error(`The app is incomplete: ${assembled} is missing`)
  const checkouts = opts.checkouts ?? {}
  const dshRoot = checkouts.dsh ?? join(homedir(), 'code', 'dsh-pinned')
  return {
    source: 'checkouts',
    guard,
    dsh: { args: ['--import', 'tsx', 'apps/cli/src/bin.ts'], cwd: dshRoot, root: dshRoot },
    apiPackage: checkouts.api ?? join(homedir(), 'code', 'dsh-agents-api'),
    hostedSandboxes: join(opts.resources, 'sandbox', 'src', 'main.mjs'),
    webDir: checkouts.web ?? join(here, '..'),
    webArgs: [], // production server: needs a prior `pnpm build`
    webStandalone: false,
  }
}

/**
 * The screen helper (cua-driver) the assemble script placed in `resources/cua/`, for DSH's cua-driver adapter in the API
 * host (Linux only: Windows and macOS use DSH's own providers). `undefined` when this build has none.
 * @param {string} resources
 */
export function screenDriverFor(resources, platform = process.platform, exists = existsSync) {
  if (platform !== 'linux') return undefined
  const file = join(resources, 'cua', 'cua-driver')
  return exists(file) ? file : undefined
}
