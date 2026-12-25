// Escape twice stops bots that use this computer's screen, like Stop in the tray. The keys are told by Agentry Link's
// `person.mjs` (Windows only), and only while a bot uses the screen.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * @param {{ electron: any, dir?: string, screen: { get(): { busy: boolean, stopped: boolean }, stop(on: boolean): Promise<unknown> }, platform?: string, load?: () => Promise<any> }} deps
 * @returns {{ sync(): Promise<void>, close(): void }} `sync` after each change of `screen`
 */
export function createScreenEscape({ electron, dir, screen, platform = process.platform, load = () => import(pathToFileURL(join(dir, 'person.mjs')).href) }) {
  let off
  let over = false
  const wanted = () => !over && screen.get().busy && !screen.get().stopped
  const close = () => { off?.(); off = undefined }
  return {
    async sync() {
      if (platform !== 'win32' || !dir) return
      if (!wanted()) return close()
      if (off) return
      const { onEscapeTwice } = await load()
      if (wanted()) off ??= onEscapeTwice({ electron, run: () => void screen.stop(true) })
    },
    close() { over = true; close() },
  }
}
