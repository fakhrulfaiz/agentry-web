// Which version an agent on this computer has, the newest there is, and how to bring it there. An agent is updated the way
// it was installed: its own updater, the npm (pnpm, Bun) that put it there, or this app's folder. The rules for telling
// these apart follow T3 Code (MIT, https://github.com/pingdotgg/t3code, provider maintenance). No Electron import here.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'

const LOOK_MS = 5000
const KEEP_MS = 60 * 60_000
const RETRY_MS = 5 * 60_000
const CLAUDE_RELEASES = 'https://downloads.claude.ai/claude-code-releases'
const VERSION = /(?<![\w.])(\d+)\.(\d+)\.(\d+)(?![\w.-])/u

export const versionIn = (text) => VERSION.exec(text)?.[0]

/** Whether `a` is newer than `b`. */
export function isNewer(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}

/**
 * How the program at `file` was installed: `app` (this app's own folder), `own` (its own installer), `npm` with the folder
 * it is in, `pnpm`, `bun`, or `other`, which only the person can update.
 * @param {{ pkg: string, ownPath?: RegExp }} agent
 */
export function installedBy(agent, file, { prefix, real = realpathSync, exists = existsSync } = {}) {
  const plain = (path) => path.replaceAll('\\', '/')
  let target = file
  try { target = real(file) } catch { /* as it is */ }
  const paths = [file, target].map(plain)
  if (prefix !== undefined && paths[0].toLowerCase().startsWith(`${plain(prefix).toLowerCase()}/`)) return { by: 'app' }
  if (agent.ownPath && paths.some((path) => agent.ownPath.test(path))) return { by: 'own' }
  if (paths.some((path) => /\/\.bun\//iu.test(path))) return { by: 'bun' }
  if (paths.some((path) => /\/pnpm\//iu.test(path))) return { by: 'pnpm' }
  if (paths.some((path) => /\/(?:homebrew|linuxbrew|Cellar|Caskroom|mise|asdf|\.volta)\/|^\/nix\//iu.test(path))) return { by: 'other' }
  // Off Windows the program is a link into `<prefix>/lib/node_modules`; on Windows a launcher beside `node_modules`.
  const at = paths[1].indexOf(`/lib/node_modules/${agent.pkg}/`)
  if (at > 0) return { by: 'npm', prefix: paths[1].slice(0, at) }
  if (exists(join(dirname(file), 'node_modules', ...agent.pkg.split('/')))) return { by: 'npm', prefix: dirname(file) }
  return { by: 'other' }
}

/** The channel a person chose for Claude Code's own updates; `latest` when they did not. */
function claudeChannel(home) {
  try { return JSON.parse(readFileSync(join(home, '.claude', 'settings.json'), 'utf8')).autoUpdatesChannel === 'stable' ? 'stable' : 'latest' } catch { return 'latest' }
}

/** The newest version an agent can be brought to, asked once an hour. Nothing about the person or this computer is sent. */
export function createLatest({ fetch: get = fetch, home, now = Date.now }) {
  const known = new Map()
  const ask = async (url, read) => {
    const had = known.get(url)
    if (had && now() - had.at < (had.version ? KEEP_MS : RETRY_MS)) return had.version
    const version = await get(url, { signal: AbortSignal.timeout(LOOK_MS) }).then(async (r) => (r.ok ? versionIn(await read(r)) : undefined), () => undefined).catch(() => undefined)
    known.set(url, { at: now(), version })
    return version
  }
  return {
    of: (id, agent, by) => (id === 'claude-code' && by === 'own'
      ? ask(`${CLAUDE_RELEASES}/${claudeChannel(home)}`, (r) => r.text())
      : ask(`https://registry.npmjs.org/${agent.pkg.replace('/', '%2f')}/latest`, async (r) => String((await r.json()).version ?? ''))),
    forget: () => known.clear(),
  }
}
