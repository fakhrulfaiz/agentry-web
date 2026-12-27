// Per-server health: ok / transient / blocked.
//   ok         the last look succeeded
//   transient  network trouble, a timeout, a restarting server: retried with jittered backoff (2 s doubling to 5 min);
//              reads "Can't reach" only after 2 minutes of trying; never reworded as a rejected key
//   blocked    only a 401/403 on an authenticated call (key rejected / not allowed), or an address that now points to
//              another server: waits for the person (new key, or remove)
// A healthy server is looked at every minute; a window refocus or `kick()` looks again at once.
export const HEALTHY_MS = 60_000
export const BACKOFF_FIRST_MS = 2000
export const BACKOFF_MAX_MS = 300_000
export const CANT_REACH_AFTER_MS = 120_000

const BLOCKING = new Set(['key-rejected', 'key-not-allowed', 'different-server', 'keycloak-only', 'own-api'])

/** What a probe or check result means for the status. */
export function classify(result) {
  if (result.ok) return { state: 'ok' }
  if (BLOCKING.has(result.error)) return { state: 'blocked', reason: result.error }
  if (result.error === 'needs-update') return { state: 'ok', notice: 'needs-update' }
  return { state: 'transient', reason: result.error }
}

/** The delay before the next look after `failures` failures in a row (jitter in [0.8, 1.2)). */
export function backoffMs(failures, random = Math.random) {
  const base = Math.min(BACKOFF_MAX_MS, BACKOFF_FIRST_MS * 2 ** Math.max(0, failures - 1))
  return Math.round(Math.min(BACKOFF_MAX_MS, base * (0.8 + random() * 0.4)))
}

/**
 * @param {{ ids(): string[], check(id: string): Promise<object>, onChange(id: string, status: object): void,
 *   now?: () => number, random?: () => number, setTimer?: (fn: () => void, ms: number) => any, clearTimer?: (t: any) => void }} deps
 */
export function createMonitor({ ids, check, onChange, now = Date.now, random = Math.random, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const entries = new Map() // id -> { status, failures, firstFailureAt, timer, running }
  const statusOf = (e) => ({
    state: e.state, reason: e.reason, notice: e.notice,
    cantReach: e.state === 'transient' && e.firstFailureAt !== undefined && now() - e.firstFailureAt >= CANT_REACH_AFTER_MS,
    nextInMs: e.nextInMs,
  })
  let stopped = false

  function entry(id) {
    if (!entries.has(id)) entries.set(id, { state: 'ok', failures: 0 })
    return entries.get(id)
  }

  async function look(id) {
    const e = entry(id)
    if (stopped || e.running) return
    e.running = true
    clearTimer(e.timer)
    let result
    try { result = await check(id) } catch { result = { ok: false, error: 'timeout' } }
    e.running = false
    if (stopped) return
    const verdict = classify(result)
    const shown = (st) => JSON.stringify([st.state, st.reason, st.notice, st.cantReach])
    const before = shown(statusOf(e))
    e.state = verdict.state
    e.reason = verdict.reason
    e.notice = verdict.notice
    if (verdict.state === 'ok') { e.failures = 0; e.firstFailureAt = undefined; e.nextInMs = HEALTHY_MS }
    else if (verdict.state === 'transient') {
      e.failures += 1
      e.firstFailureAt ??= now()
      e.nextInMs = backoffMs(e.failures, random)
    } else { e.nextInMs = undefined } // blocked: no retry until the person acts
    if (e.nextInMs !== undefined) e.timer = setTimer(() => look(id), e.nextInMs)
    if (shown(statusOf(e)) !== before) onChange(id, statusOf(e))
  }

  return {
    status: (id) => statusOf(entry(id)),
    /** Starts looking at every saved server. */
    start() { stopped = false; for (const id of ids()) void look(id) },
    /** Look at one server (or all) now: window refocus, a new key, a network change. A blocked server is looked at too. */
    kick(id) { for (const x of id ? [id] : ids()) { const e = entry(x); e.nextInMs = undefined; void look(x) } },
    forget(id) { const e = entries.get(id); if (e) clearTimer(e.timer); entries.delete(id) },
    stop() { stopped = true; for (const e of entries.values()) clearTimer(e.timer) },
  }
}
