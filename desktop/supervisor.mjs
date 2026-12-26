// Keeps one child process running. It starts the child, waits until its health address answers, restarts it when it
// exits (1 s, 2 s, 4 s, then every 5 minutes) and stops it for good on `stop()`. On POSIX the child leads its own
// process group, so `stop()` ends everything it started; `guard.mjs` (loaded into each child) ends the child when
// the shell itself is gone.
import { spawn as nodeSpawn } from 'node:child_process'
import { closeSync, mkdirSync, openSync, renameSync, statSync, truncateSync } from 'node:fs'
import { dirname } from 'node:path'

export const BACKOFF_MS = [1000, 2000, 4000]
export const LONG_BACKOFF_MS = 300_000
const STABLE_UP_MS = 60_000
const POLL_MS = 500

/** @typedef {'starting'|'up'|'restarting'|'failed'|'asleep'} SupervisorState */

async function defaultProbe(url, anyResponse, headers) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000), redirect: 'manual', ...(headers ? { headers } : {}) })
    await res.body?.cancel()
    return anyResponse ? true : res.ok
  } catch {
    return false
  }
}

function signalTree(child, signal) {
  if (child.pid === undefined) return
  try {
    if (process.platform === 'win32') child.kill(signal)
    else process.kill(-child.pid, signal)
  } catch {
    try { child.kill(signal) } catch { /* already gone */ }
  }
}

function openLog(file) {
  if (!file) return 'ignore'
  mkdirSync(dirname(file), { recursive: true })
  // A log over 5 MB becomes `<file>.1` (the one before it is replaced); if it cannot be moved, it is emptied.
  try {
    if (statSync(file).size > 5_000_000) {
      try { renameSync(file, `${file}.1`) } catch { truncateSync(file, 0) }
    }
  } catch { /* no file yet */ }
  return openSync(file, 'a', 0o600)
}

/**
 * @param {{ name: string, command: string, args: string[], env: Record<string,string>, cwd: string,
 *   stdin?: string | (() => string), probeHeaders?: Record<string, string>,
 *   healthUrl?: string, healthAny?: boolean, healthTimeoutMs?: number, logFile?: string, asleep?: boolean,
 *   onState?: (state: SupervisorState, info: { attempt: number, nextInMs?: number, pid?: number }) => void }} spec
 * @param {{ spawn?: typeof nodeSpawn, probe?: (url: string, any: boolean) => Promise<boolean> }} [deps]
 * @returns {{ stop(): Promise<void>, state(): SupervisorState, pid(): number | undefined, restart(patch?: object): Promise<void>, sleep(): Promise<void>, wake(): Promise<void> }}
 */
export function supervise(spec, deps = {}) {
  const spawn = deps.spawn ?? nodeSpawn
  const probe = deps.probe ?? defaultProbe
  const healthTimeoutMs = spec.healthTimeoutMs ?? 180_000
  let state = spec.asleep ? 'asleep' : 'starting'
  let child = null
  let stopped = spec.asleep === true
  let asleep = stopped // not wanted now: nothing starts until `wake()`, a restart only takes the new settings
  let closed = false // stop() was called: nothing starts again
  let turn = Promise.resolve() // restarts, one at a time
  let attempt = 0
  let upSince = null
  let timer = null
  let exited = null // resolves when the current child has gone

  function emit(next, info = {}) {
    state = next
    spec.onState?.(next, { attempt, pid: child?.pid, ...info })
  }

  async function waitHealthy(proc, startedAt) {
    if (!spec.healthUrl) return true
    while (!stopped && child === proc) {
      if (await probe(spec.healthUrl, spec.healthAny === true, spec.probeHeaders)) return true
      if (Date.now() - startedAt > healthTimeoutMs) return false
      await new Promise((resolve) => { timer = setTimeout(resolve, POLL_MS) })
      timer = null
    }
    return false
  }

  function start() {
    if (stopped) return
    emit('starting')
    let fd = 'ignore'
    try { fd = openLog(spec.logFile) } catch { /* the child still runs without a log */ }
    const proc = spawn(spec.command, spec.args, {
      cwd: spec.cwd,
      env: spec.env,
      stdio: [spec.stdin === undefined ? 'ignore' : 'pipe', fd, fd],
      detached: process.platform !== 'win32',
      windowsHide: true,
    })
    if (spec.stdin !== undefined && proc.stdin) {
      // One line of start-up settings (secrets) over the pipe, never the environment or the command line.
      proc.stdin.on('error', () => {})
      proc.stdin.write(`${typeof spec.stdin === 'function' ? spec.stdin() : spec.stdin}\n`)
    }
    if (typeof fd === 'number') try { closeSync(fd) } catch { /* handed to the child */ }
    child = proc
    const startedAt = Date.now()
    exited = new Promise((resolve) => {
      let done = false
      const finish = (why) => {
        if (done) return
        done = true
        resolve()
        if (child !== proc) return
        const ranFor = upSince === null ? 0 : Date.now() - upSince
        child = null
        upSince = null
        if (stopped) return
        if (ranFor >= STABLE_UP_MS) attempt = 0
        scheduleRestart(why)
      }
      proc.once('exit', () => finish('exit'))
      proc.once('error', () => finish('error'))
    })
    waitHealthy(proc, startedAt).then((ok) => {
      if (stopped || child !== proc) return
      if (ok) {
        upSince = Date.now()
        emit('up')
      } else {
        // Never answered: end it; the exit handler schedules the restart.
        signalTree(proc, 'SIGKILL')
      }
    })
  }

  function scheduleRestart() {
    const delay = attempt < BACKOFF_MS.length ? BACKOFF_MS[attempt] : LONG_BACKOFF_MS
    attempt += 1
    emit(delay === LONG_BACKOFF_MS ? 'failed' : 'restarting', { nextInMs: delay })
    timer = setTimeout(() => { timer = null; start() }, delay)
  }

  async function end() {
    if (timer) { clearTimeout(timer); timer = null }
    const proc = child
    if (!proc) return
    const gone = exited
    signalTree(proc, 'SIGTERM')
    const kill = setTimeout(() => signalTree(proc, 'SIGKILL'), 5000)
    await gone
    clearTimeout(kill)
    // Anything left in the group (a worker that ignored SIGTERM) goes too.
    if (process.platform !== 'win32') { try { process.kill(-proc.pid, 'SIGKILL') } catch { /* none left */ } }
  }

  if (!asleep) start()
  return {
    state: () => state,
    pid: () => child?.pid,
    async stop() {
      closed = true
      stopped = true
      await turn
      await end()
    },
    /** Ends the child and starts a fresh one at once (a settings change), without counting as a crash. Changes made close together run one after the other; none is lost. */
    restart(patch) {
      if (closed) return Promise.resolve()
      if (patch) Object.assign(spec, patch)
      const run = async () => {
        if (closed || asleep) return
        stopped = true
        await end()
        if (closed) return
        stopped = false
        attempt = 0
        child = null
        start()
      }
      turn = turn.then(run, run)
      return turn
    },
    /** Ends the child until `wake()`. */
    sleep() {
      const run = async () => {
        if (closed || asleep) return
        asleep = true
        stopped = true
        await end()
        child = null
        if (!closed) emit('asleep')
      }
      turn = turn.then(run, run)
      return turn
    },
    wake() {
      const run = async () => {
        if (closed || !asleep) return
        asleep = false
        stopped = false
        attempt = 0
        start()
      }
      turn = turn.then(run, run)
      return turn
    },
  }
}
