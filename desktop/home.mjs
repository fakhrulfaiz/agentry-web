// Home: which Agentry does the work, this computer or a server. While home is a server, this computer's own API sleeps
// (its data stays) and wakes only when its window is shown. No Electron import here.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LOCAL_ID } from './connections.mjs'

/** How long this computer's Agentry stays awake after its window was left. */
export const REST_MS = 10 * 60_000
const LOOK_AGAIN_MS = 60_000

/** This computer's own server id, as the API wrote it beside its database: known while the API sleeps too. */
export function ownServerId(userData) {
  try { return readFileSync(join(userData, 'data', 'server-id'), 'utf8').trim() || undefined } catch { return undefined }
}

/**
 * @param {{ settings(): { home: string | null, share: boolean }, save(change: { home: string }): void,
 *   connections: { get(id: string): object | undefined, active(): { id: string } },
 *   handle(): { isAwake(): boolean, wake(): Promise<void>, sleep(): Promise<void> } | null,
 *   busy(): Promise<boolean>, onAwake(): void, onAsleep(): Promise<void> | void, onChange(): void, restMs?: number, lookAgainMs?: number }} deps
 */
export function createHome({ settings, save, connections, handle, busy, onAwake, onAsleep, onChange, restMs = REST_MS, lookAgainMs = LOOK_AGAIN_MS }) {
  let timer = null
  let told = false // whether what runs beside the API was started
  const id = () => { const home = settings().home; return home && home !== LOCAL_ID && connections.get(home) ? home : LOCAL_ID }
  const elsewhere = () => id() !== LOCAL_ID
  /** Whether this computer's own Agentry must run now. */
  const wanted = () => !elsewhere() || settings().share || connections.active().id === LOCAL_ID

  function later(ms) {
    clearTimeout(timer)
    timer = setTimeout(() => { void rest() }, ms)
    timer.unref?.()
  }
  async function rest() {
    if (wanted() || !handle()?.isAwake()) return
    if (await busy().catch(() => false)) return later(lookAgainMs)
    if (wanted()) return // shown again while we asked
    await onAsleep()
    told = false
    await handle().sleep()
    onChange()
  }
  return {
    id,
    isServer: elsewhere,
    /** Whether the API starts with the app. */
    startsAwake: () => !elsewhere() || settings().share,
    /** Its own API answers: what runs beside it may start (once per waking). */
    awake() { if (!told) { told = true; onAwake() } },
    async wake() {
      clearTimeout(timer)
      if (!handle().isAwake()) { await handle().wake(); onChange() }
      this.awake()
    },
    /** After the window moved, home changed or sharing was switched: sleeps in a while when nothing needs it. `now` for a home chosen before anything was made here. */
    consider({ now = false } = {}) {
      clearTimeout(timer)
      if (!wanted() && handle()?.isAwake()) { if (now) void rest(); else later(restMs) }
    },
    set(next) { save({ home: next }); onChange() },
    stop() { clearTimeout(timer) },
  }
}
