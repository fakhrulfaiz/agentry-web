// Ties the pieces of Task 7 together: the saved connections, their health, switching, the window per connection,
// and the key hand-over. No Electron import here (everything comes in through `deps`), so it is tested directly.
import { HEADER, PLACE_HEADER } from './capability.mjs'
import { LOCAL_ID, connectionMessage, partitionFor, versionBehind } from './connections.mjs'
import { redeemCode } from './pairing.mjs'
import { createMonitor } from './server-status.mjs'
import { SignInError } from './signin.mjs'
import { PRECHECK_MS, createSwitcher } from './switcher.mjs'

export const hostOf = (c) => (c.kind === 'server' ? c.host ?? new URL(c.url).host : 'this computer')
/** Window title: `Agentry - <name> (<host>)`. */
export const titleFor = (c) => (c.kind === 'server' ? `Agentry - ${c.name} (${hostOf(c)})` : 'Agentry - This computer')

/**
 * @param {{ connections: ReturnType<typeof import('./connections.mjs').createConnections>,
 *   handle: { webUrl: string, apiUrl: string, key: string, launchToken: string, switchApi(url: string | null): Promise<void> },
 *   windows: { rebuild(next: object): Promise<void>, showConnections(): void, leaveConnections(): void },
 *   cookies(partition: string): { set(c: object): Promise<void> }, clearPartition(partition: string): Promise<void>, prepare(partition: string, place: string): void,
 *   wake?(): Promise<void>, isAwake?(): boolean, onActivated?(connection: object): void, onRemoved?(id: string): void,
 *   signIn: Function, appVersion: string, colors: Record<string, string>, fetch?: typeof fetch, onChange(): void }} deps
 */
export function createManager(deps) {
  const { connections, handle, windows } = deps
  const doFetch = deps.fetch ?? fetch
  const versions = new Map()
  const reasons = new Map() // last pre-check failure per id
  const counts = new Map() // id -> { at, n }
  let switching = null
  let started = false

  const serverIds = () => connections.list().filter((c) => c.kind === 'server').map((c) => c.id)
  const monitor = createMonitor({
    ids: serverIds,
    check: async (id) => {
      const result = await connections.check(id)
      if (result.ok) { versions.set(id, result.version); connections.markOk(id) }
      return result
    },
    onChange: () => deps.onChange(),
  })

  /** The address of a connection's API. */
  const placeOf = (c) => (c.kind === 'server' ? c.url : handle.apiUrl)
  const switcher = createSwitcher({
    get: (id) => connections.get(id),
    reachable: async (c) => {
      const result = await connections.reach(c.id, PRECHECK_MS)
      if (result.ok) reasons.delete(c.id); else reasons.set(c.id, result.error)
      return result.ok
    },
    activate: async (c) => {
      if (c.kind === 'local') await deps.wake?.()
      await handle.switchApi(c.kind === 'server' ? c.url : null)
      connections.setActive(c.id)
      deps.prepare(partitionFor(c.id), placeOf(c))
      await windows.rebuild({ partition: partitionFor(c.id), title: titleFor(c), color: c.kind === 'server' ? deps.colors[c.color] : null })
      deps.onActivated?.(c)
    },
    onEvent: (event) => {
      switching = event.type === 'connecting' ? event.id : null
      deps.onChange()
    },
  })

  /** Called by the window before it shows the app: signs the window's own session in to the web child. */
  async function signInActive() {
    const c = connections.active()
    const key = c.kind === 'local' ? handle.key : connections.key(c.id)
    try {
      await deps.signIn({ webUrl: handle.webUrl, key, cookies: deps.cookies(partitionFor(c.id)), headers: { [HEADER]: handle.launchToken, [PLACE_HEADER]: placeOf(c) } })
      return true
    } catch (error) {
      if (error instanceof SignInError && error.kind === 'key-rejected' && c.kind === 'server') {
        monitor.kick(c.id)
        windows.showConnections()
        return false
      }
      return true // other trouble: the app page shows its own state
    }
  }

  async function botCount(c) {
    const cached = counts.get(c.id)
    if (cached && Date.now() - cached.at < 60_000) return cached.n
    if (c.kind === 'local' && deps.isAwake?.() === false) return cached?.n ?? null
    const base = c.kind === 'server' ? c.url : handle.apiUrl
    const key = c.kind === 'server' ? connections.key(c.id) : handle.key
    let n = null
    try {
      const res = await doFetch(`${base}/v1/bots?limit=100`, {
        headers: { authorization: `Bearer ${key}`, 'openai-beta': 'agents=v1', ...(c.kind === 'local' ? { [HEADER]: handle.launchToken } : {}) },
        signal: AbortSignal.timeout(3000),
      })
      if (res.ok) { const body = await res.json(); if (Array.isArray(body?.data)) n = body.data.length }
    } catch { /* unknown */ }
    counts.set(c.id, { at: Date.now(), n })
    return n
  }

  const sleeps = (c) => c.kind === 'local' && deps.isAwake?.() === false

  const dto = async () => {
    const active = connections.active()
    const list = []
    for (const c of connections.list()) {
      const status = c.kind === 'server' ? monitor.status(c.id) : { state: 'ok' }
      list.push({
        id: c.id, name: c.name, kind: c.kind, host: hostOf(c), color: deps.colors[c.color], active: c.id === active.id,
        state: status.state, reason: status.reason, notice: status.notice, cantReach: status.cantReach === true,
        message: status.reason ? connectionMessage(status.reason) : undefined,
        behind: c.kind === 'server' && versionBehind(versions.get(c.id), deps.appVersion),
        bots: await botCount(c),
        switching: switching === c.id,
        asleep: sleeps(c),
      })
    }
    return { connections: list, failed: Object.fromEntries([...reasons].map(([id, code]) => [id, connectionMessage(code)])) }
  }

  return {
    connections, monitor,
    signInActive,
    state: dto,
    /** One line for the tray tooltip. */
    tooltip() {
      const c = connections.active()
      const status = c.kind === 'server' ? monitor.status(c.id) : { state: 'ok' }
      const suffix = status.state === 'blocked' ? ' (key rejected)' : status.state === 'transient' && status.cantReach ? " (can't reach)" : ''
      return `${titleFor(c)}${suffix}`
    },
    /** The places this window can show, for the switcher in the app: names and colours, never an address or a key. */
    places: () => connections.list().map((c) => ({ id: c.id, name: c.name, color: deps.colors[c.color], active: c.id === connections.active().id, ...(sleeps(c) ? { asleep: true } : {}) })),
    start() { if (!started) { started = true; monitor.start() } },
    stop() { monitor.stop() },
    focus() { monitor.kick() },
    select: (id) => switcher.select(id),
    async add(input) {
      // A code instead of a key: this computer asks the host for a key of its own first.
      if (input.code && !input.key) {
        const redeemed = await redeemCode({ url: input.url, code: input.code, doFetch, headers: deps.headers?.() ?? {} })
        if (redeemed.error) return redeemed
        input = { ...input, key: redeemed.key }
      }
      const result = await connections.add(input)
      if (result.error) return { error: result.error, message: connectionMessage(result.error) }
      monitor.kick(result.connection.id)
      deps.onChange()
      return { ok: true, id: result.connection.id }
    },
    async rekey(id, key) {
      const result = await connections.rekey(id, key)
      if (result.error) return { error: result.error, message: connectionMessage(result.error) }
      monitor.kick(id)
      if (connections.active().id === id) await this.select(id)
      deps.onChange()
      return { ok: true }
    },
    /** Forget: the entry, its key and its browser session go; the server's own data is untouched. */
    async remove(id) {
      const wasActive = connections.active().id === id
      if (!connections.remove(id)) return { error: 'not-allowed' }
      monitor.forget(id)
      await deps.clearPartition(partitionFor(id)).catch(() => {})
      deps.onRemoved?.(id)
      if (wasActive) await switcher.select(LOCAL_ID)
      deps.onChange()
      return { ok: true }
    },
    leave() { windows.leaveConnections() },
  }
}
