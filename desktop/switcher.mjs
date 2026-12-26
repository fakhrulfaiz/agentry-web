// Switching the active connection: every click is taken at once and the LATEST click wins. A switch under way is
// replaced; the window stays where it is until the target is ready. A server is first asked to answer within 3 s,
// and if it does not, nothing changes (the person gets Try again / Remove / Stay). Local is never pre-checked.
// Activations (restarting the web child) run one at a time, so two clicks never restart it twice at once.
export const PRECHECK_MS = 3000

/**
 * @param {{ get(id: string): object | undefined, reachable(connection: object): Promise<boolean>,
 *   activate(connection: object): Promise<void>, onEvent(event: object): void }} deps
 */
export function createSwitcher({ get, reachable, activate, onEvent }) {
  let latest = 0
  let queue = Promise.resolve()
  let target = null
  return {
    /** The connection being switched to, or null. */
    target: () => target,
    /** @returns {Promise<{ result: 'switched' | 'unreachable' | 'superseded' | 'failed', id: string }>} */
    async select(id) {
      const mine = ++latest
      const connection = get(id)
      if (!connection) return { result: 'failed', id }
      target = id
      onEvent({ type: 'connecting', id })
      if (connection.kind === 'server') {
        const ok = await reachable(connection).catch(() => false)
        if (mine !== latest) return { result: 'superseded', id }
        if (!ok) { target = null; onEvent({ type: 'unreachable', id }); return { result: 'unreachable', id } }
      }
      const run = queue.then(async () => {
        if (mine !== latest) return 'superseded'
        try { await activate(connection) } catch (error) { return { failed: error } }
        return 'switched'
      })
      queue = run.then(() => {}, () => {})
      const outcome = await run
      if (outcome === 'superseded') return { result: 'superseded', id }
      if (mine === latest) target = null
      if (outcome !== 'switched') { onEvent({ type: 'failed', id }); return { result: 'failed', id } }
      onEvent({ type: 'switched', id })
      return { result: 'switched', id }
    },
  }
}

/** The 3 s pre-check: does the server answer its public descriptor, and is it the pinned one? */
export function createReachability({ probe, timeoutMs = PRECHECK_MS }) {
  return async (connection) => {
    const found = await probe(connection, timeoutMs)
    return found.ok === true
  }
}

/**
 * At launch: the remembered connection when it answers within the pre-check, otherwise This computer, silently
 * (the caller shows one line in the window).
 * @returns {Promise<{ connection: object, fellBack?: object }>}
 */
export async function startupConnection({ active, local, reachable }) {
  if (active.kind !== 'server') return { connection: active }
  const ok = await reachable(active).catch(() => false)
  return ok ? { connection: active } : { connection: local, fellBack: active }
}
