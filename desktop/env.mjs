// The environment a child gets. It is built from an allow-list and never from process.env: nothing from the
// person's shell (keys, URLs, AGENTRY_* values) reaches the API host or the web server, and no .env file is read.

/** Names the DSH host would otherwise fill in from a `.env` in its root (`DSH_ROOT/.env`): set to empty for the child. */
export const BLANKED_NAMES = [
  'AGENTRY_DATABASE_URL',
  'AGENTRY_DEV_KEY',
  'AGENTRY_WORKSPACES',
  'COMPOSIO_API_KEY',
  'DEEPSEEK_API_KEY',
]

/**
 * @param {Record<string, string>} allow the only variables the child gets
 * @param {string[]} blank names defined as empty so nothing can fill them in (a name in `allow` keeps its value)
 * @returns {Record<string, string>}
 */
export function childEnv(allow, blank = []) {
  const env = {}
  for (const name of blank) env[name] = ''
  for (const [name, value] of Object.entries(allow)) {
    if (typeof value === 'string') env[name] = value
  }
  return env
}

/**
 * The operating system's own essentials, fixed per platform (not read from the shell, except the few Windows
 * system paths a process cannot start without).
 * @param {NodeJS.Platform} platform
 * @param {Record<string, string | undefined>} [system] where the Windows system values come from
 */
export function baseEnv(platform, system = process.env) {
  if (platform === 'win32') {
    const keep = ['SystemRoot', 'windir', 'ComSpec', 'PATHEXT']
    const env = {}
    for (const name of keep) if (system[name]) env[name] = system[name]
    const root = system.SystemRoot ?? 'C:\\Windows'
    env.PATH = `${root}\\System32;${root}`
    return env
  }
  if (platform === 'darwin') return { PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin' }
  return { PATH: '/usr/local/bin:/usr/bin:/bin' }
}
