// Starts Agentry's two children on this machine, the way scripts/local-launch.sh does (SQLite mode):
//   1. the DSH host running the "agents" profile with the Agentry local patch (the API), then
//   2. the Next.js server (apikey mode), once the API answers.
// Both run on Electron's own Node (ELECTRON_RUN_AS_NODE=1), on free loopback ports, with an environment built from
// an allow-list (env.mjs). Nothing is read from the shell's environment or from any .env file.
import { createHash, randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync, readlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { HEADER } from './capability.mjs'
import { homedir, userInfo } from 'node:os'
import { BLANKED_NAMES, baseEnv, childEnv, cuaSession, hostEnv } from './env.mjs'
import { loginShellPath, mergePaths } from './shell-path.mjs'
import { fileUrl } from './fileurl.mjs'
import { freePort } from './ports.mjs'
import { resolvePaths, SCREEN_ADAPTER } from './paths.mjs'
import { KNOWN_FEATURES } from './settings.mjs'
import { keepOldStorages } from './storage-copy.mjs'
import { supervise as realSupervise } from './supervisor.mjs'

/** The name shown in the sidebar: whose computer this is. */
const userName = () => { try { return userInfo().username } catch { return '' } }

const KEY_PATTERN = /^agk_[A-Za-z0-9_-]{43}$/

const newKey = () => `agk_${randomBytes(32).toString('base64url')}`

/**
 * The sign-in key, made once; same format and hash as the API's ensureLocalKey. It is kept in the secrets store, where no
 * other program can just read it. Without one, and for a store that does not keep it, in `<dir>/local-key` (0600), where
 * older versions had it: a key found there moves to the store.
 */
export function ensureLocalKey(dir, secrets) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, 'local-key')
  const valid = (text) => { const value = text?.trim() ?? ''; return KEY_PATTERN.test(value) ? value : undefined }
  let inFile
  try { inFile = valid(readFileSync(file, 'utf8')) } catch (error) { if (error.code !== 'ENOENT') throw error }
  const key = inFile ?? valid(secrets?.get('local-key')) ?? newKey()
  let kept = false
  try {
    if (secrets && secrets.get('local-key') !== key) secrets.set('local-key', key)
    kept = secrets?.get('local-key') === key
  } catch { /* the file stays */ }
  if (kept) rmSync(file, { force: true })
  else if (inFile) chmodSync(file, 0o600)
  else {
    const partial = `${file}.${process.pid}.tmp`
    writeFileSync(partial, `${key}\n`, { mode: 0o600 })
    renameSync(partial, file)
  }
  return { key, hash: `sha256:${createHash('sha256').update(key).digest('hex')}` }
}

/** A value that survives restarts: the secrets store when given, else a 0600 file in `dir`. */
function persistent(secrets, dir, name, make) {
  if (secrets) {
    let value = secrets.get(name)
    if (!value) { value = make(); secrets.set(name, value) }
    return value
  }
  const file = join(dir, name)
  try { return readFileSync(file, 'utf8').trim() } catch { /* first run */ }
  const value = make()
  writeFileSync(file, `${value}\n`, { mode: 0o600 })
  return value
}

/**
 * DSH's web-app bundle prints its own login URL (`dsh web: http://127.0.0.1:<port>/?token=...`) into the host's log. The
 * listener itself cannot go: DSH's web server is the one the API is mounted on (same port, no second one), and the
 * launch capability (capability.mjs) already refuses every request without it. A patch replaces the row's whole config, so
 * the row's other values are restated as the bundle has them (dsh-web-app/cordis.patch.yml, `web-runtime`).
 */
export const QUIET_WEB_RUNTIME = `
# Added by the desktop shell: keep DSH's token URL out of api.log.
- id: web-runtime
  config:
    publicUrl: !!js ctx.webStartup.publicUrl
    surfaceContext: true
    openBrowser: !!js ctx.webStartup.openBrowser
    printUrl: false
`

/** The rows of a profile patch this app writes itself; every other row is the person's (a model provider, say, saved by DSH in the same file). */
const OWN_ROWS = new Set(['agents-api', 'mcp-composio', 'web-runtime', 'ui-cua', 'frame-forwarding', 'app-cast', 'cua-animations', 'cua-driver-adapter'])

/** The rows of `text` that are not ours, as written. A row starts with `- ` in the first column and runs to the next . */
export function keptRows(text) {
  return text.split(/^(?=- )/mu).filter((row) => row.startsWith('- ')).filter((row) => {
    // An `insert` row names its entries one level in; any other row has one id of its own.
    const ids = row.startsWith('- insert:')
      ? [...row.matchAll(/^ {4}- id:[ \t]*["']?([^"'\s#]+)/gmu)].map((m) => m[1])
      : [/^(?:- |  )id:[ \t]*["']?([^"'\s#]+)/mu.exec(row)?.[1]]
    return !ids.some((id) => id !== undefined && OWN_ROWS.has(id))
  }).map((row) => row.trimEnd()).join('\n')
}

/** Makes `<profile>/node_modules/<name>` a link to `target`. */
function linkPackage(profileDir, name, target) {
  const link = join(profileDir, 'node_modules', ...name.split('/'))
  mkdirSync(dirname(link), { recursive: true })
  let current
  try { current = readlinkSync(link) } catch { /* none yet */ }
  if (current === target) return
  // `rmSync` with `force` leaves a Windows link whose folder is gone (an update moved it), and making the new one then fails.
  try { unlinkSync(link) } catch { rmSync(link, { recursive: true, force: true }) }
  symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir')
}

export function linkProfile(profileDir, apiPackage, patchFile, screenAdapter) {
  linkPackage(profileDir, '@agentry/api', apiPackage)
  // Named by a row of our patch, and DSH looks for it from the profile's folder.
  if (screenAdapter !== undefined && existsSync(screenAdapter)) linkPackage(profileDir, SCREEN_ADAPTER, screenAdapter)
  // `live` (DSH's default for custom profiles, and what its own web profile uses): settings saved while the app runs, such as
  // computer use turned on by the API (src/screen/host-switch.ts there), apply at once. `startup` (and the old 'off') read them
  // only at the next start.
  writeFileSync(join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-agents', private: true,
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@agentry/api'], patchReload: 'live' } },
  }, null, 2))
  writeFileSync(join(profileDir, 'cordis.yml'), '[]\n')
  // Ours new on every start (the app may be newer), the rest kept: written beside and moved over, so a crash never loses it.
  const file = join(profileDir, 'cordis.patch.yml')
  let kept = ''
  try { kept = keptRows(readFileSync(file, 'utf8')) } catch (error) { if (error.code !== 'ENOENT') throw error }
  const partial = `${file}.${process.pid}.tmp`
  writeFileSync(partial, `${readFileSync(patchFile, 'utf8').trimEnd()}\n${QUIET_WEB_RUNTIME}${kept ? `\n${kept}\n` : ''}`, { mode: 0o600 })
  renameSync(partial, file)
}

/**
 * @typedef {{ api: string, web: string, apiPort: number, webPort: number }} AppState
 * @param {{ resources: string, userData: string, dev?: boolean, features?: string[], ui?: string, modelKey?: string, workspaceRoot?: string,
 *   hostHome?: string, hostSystem?: Record<string, string | undefined>,
 *   secrets?: { get(name: string): string | undefined, set(name: string, value: string): void },
 *   checkouts?: object, runtime?: string, asleep?: boolean, onState?: (state: AppState) => void }} opts
 * @param {{ supervise?: typeof realSupervise, paths?: ReturnType<typeof resolvePaths> }} [deps]
 * @returns {Promise<{ webUrl: string, apiUrl: string, key: string, ready: Promise<void>, pids(): { api?: number, web?: number },
 *   state(): AppState, wake(): Promise<void>, sleep(): Promise<void>, isAwake(): boolean, update(change: { features?: string[], ui?: string, modelKey?: string, workspaceRoot?: string }): Promise<void>, stop(): Promise<void> }>}
 */
export async function startAgentry(opts, deps = {}) {
  const supervise = deps.supervise ?? realSupervise
  const paths = deps.paths ?? resolvePaths({ resources: opts.resources, dev: opts.dev })
  const { userData } = opts
  let workspaceRoot = opts.workspaceRoot ?? join(userData, 'workspaces')
  mkdirSync(workspaceRoot, { recursive: true })
  const runtime = opts.runtime ?? process.execPath // the web child (and, without a shipped node, the API host)
  const apiRuntime = opts.runtime ?? paths.nodeBinary ?? runtime // Windows: the API host runs on the shipped node.exe
  const dataDir = join(userData, 'data')
  const home = join(userData, 'home')
  const dshHome = join(userData, 'dsh')
  const dshRoot = paths.dsh.root ?? join(userData, 'dsh-root') // no .env in it unless a checkout is used in development
  for (const dir of [dataDir, home, dshHome, dshRoot, join(userData, 'logs'), join(userData, 'web-data')]) mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const dir of ['uploads', 'learning', 'office']) mkdirSync(join(userData, dir), { recursive: true })

  keepOldStorages(dshHome)
  const patch = join(paths.apiPackage, 'profiles', 'local.patch.yml')
  if (!existsSync(patch)) throw new Error(`The API package has no profiles/local.patch.yml (${paths.apiPackage})`)
  linkProfile(join(dshHome, 'profiles', 'agents'), paths.apiPackage, patch, opts.cuaDriver ? paths.screenAdapter : undefined)

  const { key, hash } = ensureLocalKey(dataDir, opts.secrets)
  const secretsKey = persistent(opts.secrets, dataDir, 'secrets-key', () => randomBytes(32).toString('hex'))
  const sessionSecret = persistent(opts.secrets, dataDir, 'session-secret', () => randomBytes(32).toString('hex'))
  const [apiPort, webPort] = [await freePort(), await freePort()]
  const apiUrl = `http://127.0.0.1:${apiPort}`
  const webUrl = `http://127.0.0.1:${webPort}`

  const common = { ...baseEnv(process.platform), HOME: home, ELECTRON_RUN_AS_NODE: '1', AGENTRY_PARENT_PID: String(process.pid), AGENTRY_GUARD_GROUP: '1', AGENTRY_STDIN_CONFIG: '1' }
  // The per-launch capability (capability.mjs): handed to each child over stdin, never in an environment.
  const launchToken = randomBytes(32).toString('hex')
  const probeHeaders = { [HEADER]: launchToken }
  const stdinLine = () => JSON.stringify({ token: launchToken, attach: [webUrl, apiUrl] })
  // Names other computers reach the API by (this computer's Tailscale name while sharing is on): DSH answers 403 to any other Host.
  let trustedHosts = opts.trustedHosts ?? []
  const apiStdinLine = () => {
    return JSON.stringify({ token: launchToken, attach: [webUrl, apiUrl], ...(opts.browser ? { browser: opts.browser } : {}), ...(opts.cuaDriver ? { cuaDriver: { path: opts.cuaDriver, env: cuaSession(process.env) } } : {}), ...(trustedHosts.length ? { shared: trustedHosts } : {}) })
  }
  if (process.platform === 'win32') common.USERPROFILE = home
  const hostPath = opts.hostPath ?? (opts.hostSystem ? undefined : (() => { const sp = loginShellPath(process.platform); return sp ? mergePaths(sp, process.env.PATH, process.platform === 'win32' ? ';' : ':') : undefined })())
  const apiEnv = (features, modelKey) => {
    const disabled = KNOWN_FEATURES.filter((f) => !features.includes(f))
    return childEnv({
      ...common,
      DSH_HOME: dshHome, DSH_ROOT: dshRoot,
      AGENTRY_DATABASE_FILE: join(dataDir, 'agentry.db'),
      AGENTRY_LOCAL_KEY_HASH: hash,
      AGENTRY_SECRETS_KEY: secretsKey,
      AGENTRY_UPLOADS_DIR: join(userData, 'uploads'),
      AGENTRY_SELF_LEARNING_DIR: join(userData, 'learning'),
      AGENTRY_OFFICE_RUNTIME: join(userData, 'office', 'primary-runtime'),
      AGENTRY_WORKSPACES: workspaceRoot,
      ...hostEnv(process.platform, { home: opts.hostHome ?? homedir(), userData, ...(opts.hostSystem ? { system: opts.hostSystem } : {}), ...(hostPath ? { path: hostPath } : {}) }),
      AGENTRY_PUBLIC_WEBHOOKS: '0',
      // DSH's own telemetry stays off, as in the Docker image.
      DSH_TELEMETRY_DISABLED: '1',
      // The agents that can be a brain or take a task: found on this computer's PATH, listed with an install command when missing.
      AGENTRY_CODING_TOOLS: 'claude-code,codex,gemini,opencode,hermes,pi',
      ...(disabled.length ? { AGENTRY_FEATURES_DISABLE: disabled.join(',') } : {}),
      ...(modelKey ? { DEEPSEEK_API_KEY: modelKey } : {}),
    }, BLANKED_NAMES)
  }
  const webEnvFor = (upstream) => childEnv({
    ...common,
    NODE_ENV: 'production',
    HOSTNAME: '127.0.0.1', PORT: String(webPort),
    AGENTRY_WEB_AUTH: 'apikey',
    AGENTRY_API_URL: upstream,
    AGENTRY_WEB_SESSION_SECRET: sessionSecret,
    AGENTRY_WEB_DATA_DIR: join(userData, 'web-data'),
    ...(userName() ? { AGENTRY_WEB_USER_NAME: userName() } : {}),
    ...(ui !== 'both' ? { AGENTRY_WEB_UI: ui } : {}),
    // Which computer a message was typed on, so that "my computer" in a chat means this one.
    ...(opts.deviceId ? { AGENTRY_WEB_DEVICE: opts.deviceId } : {}),
    ...(paths.webStandalone ? { AGENTRY_WEB_STANDALONE_SERVER: '1' } : {}),
  }, BLANKED_NAMES)

  let upstreamUrl = apiUrl
  let features = opts.features ?? ['bots']
  let ui = opts.ui ?? 'both'
  let modelKey = opts.modelKey
  const state = { api: opts.asleep ? 'asleep' : 'starting', web: 'waiting', apiPort, webPort }
  let awake = opts.asleep !== true // whether this computer's own API is wanted now (its home is here, or its window shows it)
  const emit = () => opts.onState?.({ ...state })
  let webSup = null
  let stopped = false
  const waiting = new Set()
  /** Resolves when the API answers, at once when it does; ends with an error when it cannot start or is put to sleep. */
  const apiAnswers = () => (state.api === 'up' ? Promise.resolve() : new Promise((resolve, reject) => { waiting.add({ resolve, reject }) }))
  const tell = (error) => { for (const one of waiting) { if (error) one.reject(error); else one.resolve() } waiting.clear() }

  const startWeb = () => {
    if (stopped || webSup) return
    webSup = supervise({
      name: 'web', command: runtime, cwd: paths.webDir,
      args: ['--import', fileUrl(paths.guard), join(paths.webDir, 'server.mjs'), ...paths.webArgs, '-p', String(webPort), '-H', '127.0.0.1'],
      env: webEnvFor(upstreamUrl), stdin: stdinLine, probeHeaders, healthUrl: `${webUrl}/login`, healthAny: true, logFile: join(userData, 'logs', 'web.log'),
      onState: (s) => { state.web = s; emit() },
    })
  }

  const apiArgs = () => ['--import', fileUrl(paths.guard), ...paths.dsh.args, '--profile', 'agents', '--no-open', '--host', '127.0.0.1', '--port', String(apiPort), ...trustedHosts.flatMap((h) => ['--trusted-host', h])]

  const apiSup = supervise({
    name: 'api', command: apiRuntime, cwd: paths.dsh.cwd ?? dshRoot,
    args: apiArgs(),
    env: apiEnv(features, modelKey), stdin: apiStdinLine, probeHeaders, healthUrl: `${apiUrl}/health`, logFile: join(userData, 'logs', 'api.log'), asleep: !awake,
    onState: (s) => {
      state.api = s
      emit()
      if (s === 'up') tell()
      else if (s === 'asleep') tell(new Error('asleep'))
    },
  })
  // The web server does not need the API to boot (only to answer pages), so both start at once and the wait is the slower of the two.
  startWeb()

  const ready = (async () => {
    if (awake) await apiAnswers().catch(() => {}) // put to sleep before it answered: the web server is all there is
    // Wait for the web server to answer as well.
    while (!stopped && state.web !== 'up') await new Promise((r) => setTimeout(r, 100))
  })()

  return {
    webUrl, apiUrl, key, ready, launchToken,
    /**
     * The API the window shows: a server's address, or the local one (null). The built web server serves every place at
     * once (each request says which, capability.mjs); only `next dev` has one address and starts again.
     */
    async switchApi(address) {
      upstreamUrl = address ?? apiUrl
      if (webSup && !paths.webStandalone) await webSup.restart({ env: webEnvFor(upstreamUrl) })
    },
    upstream: () => upstreamUrl,
    isAwake: () => awake,
    /** Starts this computer's own API (when home is a server it sleeps) and waits until it answers. */
    async wake({ timeoutMs = 120_000 } = {}) {
      awake = true
      await apiSup.wake()
      let timer
      const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Agentry on this computer did not start')), timeoutMs) })
      try { await Promise.race([apiAnswers(), late]) } finally { clearTimeout(timer) }
    },
    async sleep() { awake = false; await apiSup.sleep() },
    pids: () => ({ api: apiSup.pid(), web: webSup?.pid() }),
    state: () => ({ ...state }),
    async update(change) {
      if (change.ui && change.ui !== ui) {
        ui = change.ui
        // Only the web server shows or hides parts; the API is untouched.
        if (webSup) await webSup.restart({ env: webEnvFor(upstreamUrl) })
      }
      if (change.trustedHosts) {
        trustedHosts = change.trustedHosts
        await apiSup.restart({ args: apiArgs() })
        if (!change.features && !('modelKey' in change) && !change.workspaceRoot) return
      }
      if (!change.features && !('modelKey' in change) && !change.workspaceRoot) return
      if (change.features) features = change.features
      if ('modelKey' in change) modelKey = change.modelKey
      if (change.workspaceRoot) { workspaceRoot = change.workspaceRoot; mkdirSync(workspaceRoot, { recursive: true }) }
      await apiSup.restart({ env: apiEnv(features, modelKey) })
    },
    async stop() {
      stopped = true
      await Promise.all([apiSup.stop(), webSup?.stop()])
    },
  }
}
