// The environment a child gets. It is built from an allow-list and never from process.env: nothing from the
// person's shell (keys, URLs, AGENTRY_* values) reaches the API host or the web server, and no .env file is read.

/** Names the DSH host would otherwise fill in from a `.env` in its root (`DSH_ROOT/.env`): set to empty for the child. */
export const BLANKED_NAMES = [
  'AGENTRY_SANDBOX_URL',
  'AGENTRY_SANDBOX_KEY',
  'AGENTRY_SANDBOX_ADMIN_KEY',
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

/**
 * What the API child needs to run things on the person's own machine (This computer): their real home folder and
 * PATH (the API itself runs with a private home), Agentry's data folder (never offered as a folder) and, on
 * Windows, their program-data folders. Given to the API child only; it hands a process it starts an allow-list of these.
 * @param {NodeJS.Platform} platform
 * @param {{ home: string, userData: string, system?: Record<string, string | undefined>, path?: string }} where (`path`: the login shell's PATH, when known)
 */
export function hostEnv(platform, { home, userData, system = process.env, path: shellPath }) {
  const env = { AGENTRY_HOST_HOME: home, AGENTRY_APP_DATA_DIR: userData }
  const path = shellPath ?? system.PATH ?? system.Path
  if (path) env.AGENTRY_HOST_PATH = path
  if (platform === 'win32') {
    // The values a Windows program needs to start (SystemDrive, ProgramFiles, PSModulePath ...); the API passes on only these names.
    const names = ['SystemDrive', 'SystemRoot', 'windir', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'USERNAME', 'USERDOMAIN', 'USERDOMAIN_ROAMINGPROFILE', 'COMPUTERNAME', 'LOGONSERVER', 'HOMEDRIVE', 'HOMEPATH', 'ALLUSERSPROFILE', 'PUBLIC', 'PSModulePath', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'ProgramData', 'CommonProgramFiles', 'CommonProgramFiles(x86)', 'CommonProgramW6432', 'OS', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'PROCESSOR_IDENTIFIER', 'PROCESSOR_LEVEL', 'PROCESSOR_REVISION', 'DriverData']
    const session = Object.fromEntries(names.filter((n) => system[n]).map((n) => [n, system[n]]))
    if (Object.keys(session).length) env.AGENTRY_HOST_SYSTEM = JSON.stringify(session)
    if (system.APPDATA) env.AGENTRY_HOST_APPDATA = system.APPDATA
    if (system.LOCALAPPDATA) env.AGENTRY_HOST_LOCALAPPDATA = system.LOCALAPPDATA
  }
  return env
}

/**
 * What an agent's own program (its installer, its sign-in) runs with: the person's home and PATH and the desktop session's
 * essentials, nothing of Agentry's. The browser a sign-in opens needs the session values.
 */
export function agentEnv(platform, { home, path, system = process.env }) {
  const names = platform === 'win32'
    ? ['SystemDrive', 'SystemRoot', 'windir', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'USERNAME', 'USERDOMAIN', 'HOMEDRIVE', 'HOMEPATH', 'ALLUSERSPROFILE', 'PUBLIC', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'ProgramData', 'APPDATA', 'LOCALAPPDATA', 'OS', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE']
    : ['LANG', 'LC_ALL', 'TMPDIR', 'SHELL', 'USER', 'LOGNAME', 'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'XDG_CURRENT_DESKTOP', 'DBUS_SESSION_BUS_ADDRESS']
  const env = Object.fromEntries(names.filter((name) => system[name]).map((name) => [name, system[name]]))
  return { ...env, HOME: home, PATH: path, ...(platform === 'win32' ? { USERPROFILE: home } : { TERM: 'xterm-256color' }) }
}

/** The names of the desktop session cua-driver needs to see the screen (Linux); the guard sets only these. */
export const CUA_SESSION_NAMES = ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'XDG_SESSION_TYPE', 'XDG_CURRENT_DESKTOP', 'DBUS_SESSION_BUS_ADDRESS']

/** Those values from the shell's own environment, for the API child's start-up line. */
export function cuaSession(system = process.env) {
  return Object.fromEntries(CUA_SESSION_NAMES.filter((name) => system[name]).map((name) => [name, system[name]]))
}

/** What the screen driver (Linux) gets: the desktop session, telemetry off, and on Wayland its Wayland mode. */
export function cuaEnv(session) {
  const picked = Object.fromEntries(CUA_SESSION_NAMES.flatMap((name) => (typeof session?.[name] === 'string' ? [[name, session[name]]] : [])))
  return { ...picked, ...(picked.XDG_SESSION_TYPE === 'wayland' ? { CUA_DRIVER_RS_ENABLE_WAYLAND: '1' } : {}), CUA_DRIVER_RS_TELEMETRY_ENABLED: '0' }
}
