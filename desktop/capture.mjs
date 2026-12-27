// A picture of the window in front, into the message box: Ctrl+Shift+Space on Windows, off until the person turns it on
// in the tray. The page only receives it (`src/ui/shell/capture.ts` there), so it works with a server as home as well.
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

export const CAPTURE_KEY = 'Control+Shift+Space'
export const CAPTURE_KEY_WORDS = 'Ctrl+Shift+Space'
/** The longest side of the picture. */
const MOST = 2400

/** "Excel - Book1.png": the name says to the agent what it looks at. */
export function pictureName(app, title) {
  const clean = (text) => String(text ?? '').replace(/\.exe$/i, '').replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim()
  const name = [clean(app), clean(title)].filter(Boolean).join(' - ').slice(0, 80).trim()
  return `${name || 'Window'}.png`
}

/** What Windows says: the window in front, and about one window. From Agentry Link's parts. */
async function windowsParts(dir) {
  const { look } = await import(pathToFileURL(join(dir, 'windows.mjs')).href)
  const front = createRequire(join(dir, 'windows.mjs'))('koffi').load('user32.dll').func('intptr __stdcall GetForegroundWindow()')
  return { look, front: () => Number(front()) }
}

/**
 * @param {{ electron: { desktopCapturer: any, globalShortcut: any, clipboard: any, Notification: any }, dir?: string, page: () => any, show: () => void, platform?: string, parts?: () => Promise<{ look(handle: number): any, front(): number }>, pid?: number }} deps
 *   `page`: the window's web contents while it shows an Agentry; `show`: brings that window to the front.
 */
export function createCapture({ electron: { desktopCapturer, globalShortcut, clipboard, Notification }, dir, page, show, platform = process.platform, parts = () => windowsParts(dir), pid = process.pid }) {
  const can = platform === 'win32' && !!dir
  let busy = false

  async function picture() {
    const { look, front } = await parts()
    const list = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
    const seen = list.map((source) => ({ id: source.id, handle: Number(source.id.split(':')[1]) })).map((one) => ({ ...one, ...look(one.handle) }))
      .filter((one) => one.open && !one.minimized && one.pid !== pid && one.exe)
    const first = front()
    // With Agentry itself in front: the window right behind it (Windows lists them from front to back).
    const chosen = seen.find((one) => one.handle === first) ?? (look(first).pid === pid ? seen[0] : undefined)
    if (!chosen) return undefined
    const scale = Math.min(1, MOST / Math.max(chosen.width, chosen.height, 1))
    const size = { width: Math.max(1, Math.round(chosen.width * scale)), height: Math.max(1, Math.round(chosen.height * scale)) }
    const source = (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: size })).find((one) => one.id === chosen.id)
    return !source || source.thumbnail.isEmpty() ? undefined : { image: source.thumbnail, name: pictureName(chosen.exe, chosen.title) }
  }

  async function run() {
    if (busy) return
    busy = true
    try {
      const taken = await picture()
      if (!taken) return say('This window cannot be captured.')
      show()
      const contents = page()
      const detail = JSON.stringify({ name: taken.name, data: taken.image.toPNG().toString('base64') })
      // The page answers by cancelling the event; an older server's page does not know it.
      const got = contents !== undefined && await contents.executeJavaScript(`!window.dispatchEvent(new CustomEvent('agentry-capture', { cancelable: true, detail: ${detail} }))`).catch(() => false)
      if (got) return
      clipboard.writeImage(taken.image)
      say('The picture is copied. Paste it in a chat.')
    } catch (error) {
      console.error(`capture: ${error.message}`)
      say('This window could not be captured.')
    } finally {
      busy = false
    }
  }

  const say = (body) => { new Notification({ title: 'Agentry', body, silent: true }).show() }

  return {
    can,
    /** @returns {boolean} false when another program has the keys */
    set(on) {
      if (!can) return true
      if (globalShortcut.isRegistered(CAPTURE_KEY)) globalShortcut.unregister(CAPTURE_KEY)
      return !on || globalShortcut.register(CAPTURE_KEY, () => void run())
    },
    run,
  }
}
