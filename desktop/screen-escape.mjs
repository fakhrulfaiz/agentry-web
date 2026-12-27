// Stops bots that use this computer's screen with a key, like Stop in the tray, and only while a bot uses the screen. The
// parts are Agentry Link's: Escape twice on Windows (`person.mjs`), a shortcut of GNOME on Linux (`linux/stop-key.mjs`).
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const from = (dir, ...path) => import(pathToFileURL(join(dir, ...path)).href)

/**
 * @param {{ electron: any, dir?: string, screen: { get(): { busy: boolean, stopped: boolean }, stop(on: boolean): Promise<unknown> }, platform?: string, load?: () => Promise<any> }} deps
 * @returns {{ sync(): Promise<void>, close(): void }} `sync` after each change of `screen`
 */
export function createScreenEscape({ electron, dir, screen, platform = process.platform, load = () => (platform === 'linux' ? from(dir, 'linux', 'stop-key.mjs') : from(dir, 'person.mjs')) }) {
  let off
  let over = false
  const wanted = () => !over && screen.get().busy && !screen.get().stopped
  const close = () => { off?.(); off = undefined }
  const run = () => void screen.stop(true)
  return {
    async sync() {
      if ((platform !== 'win32' && platform !== 'linux') || !dir) return
      if (!wanted()) return close()
      if (off) return
      const { onEscapeTwice, onStopKey } = await load()
      if (wanted()) off ??= platform === 'linux' ? onStopKey(run) : onEscapeTwice({ electron, run })
    },
    close() { over = true; close() },
  }
}

/**
 * The shortcut of GNOME, for Settings. `now`: the keys in words, '' when it is not added yet; null where there is none.
 * @returns {Promise<{ now: string, keys: string } | null>}
 */
export async function stopKeyAction(action, { dir, platform = process.platform, load = () => from(dir, 'linux', 'stop-key.mjs') }) {
  if (platform !== 'linux' || !dir) return null
  const { createStopKey, STOP_KEY } = await load()
  const key = createStopKey()
  if (action === 'add') await key.add()
  const now = await key.state()
  return now === undefined ? null : { now, keys: STOP_KEY }
}
