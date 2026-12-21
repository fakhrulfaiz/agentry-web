// Loaded into every child (`--import`). When the shell that started it is gone (crash, SIGKILL), the child and
// everything it started (the child leads its own process group on POSIX) end within a few seconds.
// With AGENTRY_STDIN_CONFIG=1 it also reads the start-up line from stdin (capability token, see capability.mjs)
// before any other code runs, and from then on refuses requests that do not carry the token.
import http from 'node:http'
import { isMainThread } from 'node:worker_threads'
import { attachToken, installGate, readConfigLine } from './capability.mjs'
import { CUA_SESSION_NAMES } from './env.mjs'

const parent = Number(process.env.AGENTRY_PARENT_PID)
if (Number.isInteger(parent) && parent > 1) {
  const gone = () => {
    try {
      process.kill(parent, 0)
      return false
    } catch (error) {
      return error.code !== 'EPERM'
    }
  }
  const timer = setInterval(() => {
    if (!gone()) return
    if (process.platform !== 'win32' && process.env.AGENTRY_GUARD_GROUP === '1') {
      try { process.kill(-process.pid, 'SIGKILL') } catch { /* fall through */ }
    }
    process.exit(0)
  }, 2000)
  timer.unref()
}

// Only the main thread of the child the shell started has the start-up line on stdin. A worker thread (node-pty's console
// worker on Windows inherits `--import` and this environment) or a process the child forks has none, and must not exit
// for lack of it.
if (isMainThread && process.env.AGENTRY_STDIN_CONFIG === '1' && (!Number.isInteger(parent) || process.ppid === parent)) {
  try {
    const config = await readConfigLine(process.stdin)
    if (typeof config.token !== 'string' || config.token.length < 16) throw new Error('bad start-up settings')
    installGate(http, config.token, { shared: Array.isArray(config.shared) ? config.shared : [] })
    if (config.sandbox && typeof config.sandbox.url === 'string' && typeof config.sandbox.key === 'string') {
      // In this process only: the spawn environment (readable by other processes of the user) never held them.
      process.env.AGENTRY_SANDBOX_URL = config.sandbox.url
      process.env.AGENTRY_SANDBOX_KEY = config.sandbox.key
    }
    if (config.browser && typeof config.browser.url === 'string' && typeof config.browser.token === 'string') {
      // The app's own browser (browser-host.mjs): address and token for this process only, as for the sandbox service.
      process.env.AGENTRY_BROWSER_URL = config.browser.url
      process.env.AGENTRY_BROWSER_TOKEN = config.browser.token
    }
    if (config.cuaDriver && typeof config.cuaDriver.path === 'string') {
      // The screen helper for DSH's cua-driver adapter (Linux): its path and the desktop session, in this process only.
      process.env.AGENTRY_CUA_DRIVER = config.cuaDriver.path
      process.env.CUA_DRIVER_RS_TELEMETRY_ENABLED = '0'
      for (const name of CUA_SESSION_NAMES) if (typeof config.cuaDriver.env?.[name] === 'string') process.env[name] = config.cuaDriver.env[name]
    }
    if (Array.isArray(config.attach) && config.attach.length) attachToken({ http, token: config.token, origins: config.attach })
  } catch (error) {
    console.error(`agentry guard: ${error.message}`)
    process.exit(1)
  }
}
