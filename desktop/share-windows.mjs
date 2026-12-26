// "Share this computer": the windows a person ticks here can be used by agents of their home server. The sharing is Agentry
// Link's (`resources/link`, share.mjs); this brings the connection: to the home server's API, with the key saved for it.
// On only for the server it was turned on for, and nothing is shared until a window is ticked in the app's own list, which
// no web page can reach. No Electron import here.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const SOCKET_PATH = '/v1/agents/computers/socket'

/** Agentry Link's parts: shipped with the app, or the checkout in development. */
export function linkDir(resources, { dev = false, exists = existsSync } = {}) {
  const found = [join(resources, 'link'), ...(dev ? [join(homedir(), 'code', 'agentry-sandbox', 'link')] : [])]
  return found.find((dir) => exists(join(dir, 'share.mjs')))
}

const loadFrom = (dir) => async () => ({
  ...(await import(pathToFileURL(join(dir, 'share.mjs')).href)), ...(await import(pathToFileURL(join(dir, 'keep.mjs')).href)),
  WebSocket: createRequire(join(dir, 'share.mjs'))('ws'),
})

/**
 * @param {{ electron: any, dir?: string, userData: string, driver?: string, name?: string,
 *   settings(): { shareWindows?: string | null, deviceId?: string | null }, save(change: object): void,
 *   connections: { get(id: string): any, key(id: string): string | undefined, reach(id: string, ms?: number): Promise<{ ok: boolean, error?: string }> },
 *   home: { id(): string, isServer(): boolean }, words(error?: string): string, onChange(): void, load?: () => Promise<any> }} deps
 */
export function createShareWindows({ electron, dir, userData, driver, name = hostname(), settings, save, connections, home, words, onChange, load = dir ? loadFrom(dir) : undefined }) {
  let sharing
  let now = { shared: 0, busy: false, watched: false, controlled: false, state: 'off', note: '' }
  let last = Promise.resolve()
  const one = (work) => { const next = last.then(work); last = next.catch(() => {}); return next }
  const isOn = () => home.isServer() && settings().shareWindows === home.id()
  const ended = (note = '') => {
    sharing?.close()
    sharing = undefined
    now = { shared: 0, busy: false, watched: false, controlled: false, state: 'off', note }
    onChange()
  }
  const target = () => {
    const c = connections.get(home.id())
    return {
      origin: c.url, key: connections.key(c.id), path: SOCKET_PATH, label: c.name,
      headers: { 'x-agentry-device': deviceId(), 'x-agentry-device-name': encodeURIComponent(name.slice(0, 100)) },
      // The key goes only to the server it was saved for.
      before: async () => { const found = await connections.reach(c.id, 5_000); return found.ok ? undefined : words(found.error) },
    }
  }
  /** This computer to every server it uses, so that they know which one a message was typed on. */
  function deviceId() {
    if (!settings().deviceId) save({ deviceId: randomUUID() })
    return settings().deviceId
  }
  async function start() {
    if (sharing || !load) return
    const { createSharing, createKeep, WebSocket } = await load()
    sharing = await createSharing({
      electron, WebSocket, brand: 'Shared windows', ownConnection: true, removedNote: 'This computer was removed on the server.',
      driver: { path: driver ?? join(dir ?? '', 'driver', 'cua-driver.exe'), home: join(userData, 'link', 'driver') },
      keep: createKeep({ dir: join(userData, 'link'), safeStorage: electron.safeStorage }),
      // Once this has returned: it is closed from here.
      onRemoved: () => setTimeout(() => { save({ shareWindows: null }); ended('This computer was removed on the server.') }, 0),
      onChange: (next) => { const before = JSON.stringify(now); now = next; if (JSON.stringify(next) !== before) onChange() },
    })
    sharing.open(target())
  }
  return {
    deviceId,
    /** The headers that name this computer. */
    headers: () => ({ 'x-agentry-device': deviceId(), 'x-agentry-device-name': encodeURIComponent(name.slice(0, 100)) }),
    /** For Settings; null while this computer is home, where bots use the screen without a server. */
    state: () => (home.isServer() && load ? { on: isOn(), server: connections.get(home.id())?.name ?? '', connected: now.state === 'connected', shared: now.shared, note: now.note } : null),
    /** For the tray. */
    tray: () => (sharing ? { shared: now.shared, paused: now.paused === true, busy: now.busy || now.watched || now.controlled } : undefined),
    /** @returns {Promise<{ ok: true } | { error: string }>} */
    set: (on) => one(async () => {
      if (!on) { save({ shareWindows: null }); ended(); return { ok: true } }
      if (!home.isServer()) return { error: 'Choose a server as home first.' }
      try {
        await start()
      } catch (error) {
        ended()
        return { error: error instanceof Error && error.constructor.name === 'CannotShare' ? error.message : 'Sharing could not start.' }
      }
      save({ shareWindows: home.id() })
      sharing?.show()
      onChange()
      return { ok: true }
    }),
    show: () => sharing?.show(),
    stop: () => sharing?.stop(),
    /** After Escape twice: agents may go on. */
    resume: () => sharing?.pause(false),
    /** At the start, and after home changed: it goes on for the server it was turned on for, and for no other. */
    follow: () => one(async () => {
      if (!isOn()) { if (sharing) ended(); return }
      await start().catch((error) => { ended(String(error?.message ?? error)) })
    }),
    close: () => { sharing?.close(); sharing = undefined },
  }
}
