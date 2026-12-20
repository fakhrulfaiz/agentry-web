// The pages behind the browser tools: Electron's own Chromium, one hidden window and one session partition per bot or chat,
// so cookies and sign-ins stay between visits and never mix between bots. Controlled through the page's own scripts and
// real input events; nothing here opens a debugging port. `electron` is passed in so the rest can be tested without it.
import { allowedUrl } from './browser-mcp.mjs'

// Runs in the page: numbers what a person could act on and lists it with the visible text.
const SNAPSHOT = `(() => {
  document.querySelectorAll('[data-agentry-ref]').forEach((e) => e.removeAttribute('data-agentry-ref'))
  const lines = []; let n = 0
  const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
  const label = (e) => (e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || e.alt || e.title || '').trim().replace(/\\s+/g, ' ').slice(0, 120)
  const walk = (node, depth) => {
    for (const e of node.children) {
      if (!visible(e) || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG'].includes(e.tagName.toUpperCase())) continue
      const tag = e.tagName.toLowerCase()
      const role = e.getAttribute('role')
      const action = tag === 'a' || tag === 'button' || tag === 'select' || tag === 'textarea' || tag === 'summary' || (tag === 'input' && e.type !== 'hidden') || role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem' || role === 'checkbox' || e.isContentEditable || e.onclick
      if (action) {
        const ref = 'e' + (++n); e.setAttribute('data-agentry-ref', ref)
        const kind = tag === 'input' ? 'input ' + e.type : (role || tag)
        const extra = (tag === 'a' && e.href ? ' -> ' + e.href : '') + (e.checked ? ' [checked]' : '') + (e.disabled ? ' [disabled]' : '')
        lines.push('  '.repeat(depth) + '- ' + kind + ' "' + label(e) + '"' + extra + ' [ref=' + ref + ']')
        if (tag !== 'a' && tag !== 'button') walk(e, depth + 1)
      } else if (/^h[1-6]$/.test(tag)) {
        lines.push('  '.repeat(depth) + '- heading "' + label(e) + '"')
      } else if (e.children.length === 0 && (e.innerText || '').trim()) {
        lines.push('  '.repeat(depth) + '- text "' + label(e) + '"')
      } else walk(e, depth)
    }
  }
  walk(document.body || document.documentElement, 0)
  return lines.slice(0, 600).join('\\n')
})()`

const rectOf = (ref) => `(() => { const e = document.querySelector('[data-agentry-ref=${JSON.stringify(ref)}]'); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`

const KEYS = { Enter: 'Return', Esc: 'Escape', ArrowDown: 'Down', ArrowUp: 'Up', ArrowLeft: 'Left', ArrowRight: 'Right', ' ': 'Space' }

/**
 * @param {{ BrowserWindow: any, session: any }} electron
 * @param {{ onChange?: (id: string, state: { url: string, title: string }) => void }} [options]
 */
export function createBrowserHost(electron, options = {}) {
  const { BrowserWindow, session } = electron
  const pages = new Map()
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  function open(id) {
    const win = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { partition: `persist:agentry-browser-${id}`, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } })
    const wc = win.webContents
    // Only web addresses, also when a page redirects or opens a window: no file:, no new windows (the page opens in place).
    wc.setWindowOpenHandler(({ url }) => { if (allowedUrl(url)) setImmediate(() => wc.loadURL(url).catch(() => {})); return { action: 'deny' } })
    wc.on('will-navigate', (event, url) => { if (!allowedUrl(url)) event.preventDefault() })
    wc.on('will-redirect', (event, url) => { if (!allowedUrl(url)) event.preventDefault() })
    const changed = () => options.onChange?.(id, { url: wc.getURL(), title: wc.getTitle() })
    wc.on('did-navigate', changed)
    wc.on('did-navigate-in-page', changed)
    wc.on('page-title-updated', changed)
    return win
  }

  function page(id) {
    const win = () => { let w = pages.get(id); if (!w || w.isDestroyed()) { w = open(id); pages.set(id, w) } return w }
    const wc = () => win().webContents
    const where = () => `Page URL: ${wc().getURL()}\nPage title: ${wc().getTitle()}`
    const settle = async () => { for (let i = 0; i < 40 && wc().isLoading(); i++) await sleep(100); await sleep(150) }
    const withSnapshot = async (note) => { await settle(); return `${note}\n${where()}\n${await wc().executeJavaScript(SNAPSHOT)}` }
    const at = async (ref) => {
      const point = await wc().executeJavaScript(rectOf(ref))
      if (!point) throw new Error(`No element with ref ${ref}: take a new snapshot.`)
      return point
    }
    const press = async (key) => {
      const keyCode = KEYS[key] ?? key
      wc().sendInputEvent({ type: 'keyDown', keyCode })
      if (key.length === 1) wc().sendInputEvent({ type: 'char', keyCode: key })
      wc().sendInputEvent({ type: 'keyUp', keyCode })
    }
    return {
      async navigate(url) { await wc().loadURL(url).catch((error) => { if (!wc().getURL()) throw error }); return withSnapshot(`Opened ${url}`) },
      async back() { if (wc().navigationHistory.canGoBack()) wc().navigationHistory.goBack(); return withSnapshot('Went back') },
      snapshot: () => withSnapshot('Snapshot'),
      async click(ref) {
        const { x, y } = await at(ref)
        for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x, y, button: 'left', clickCount: 1 })
        return withSnapshot(`Clicked ${ref}`)
      },
      async type(ref, value, submit) {
        const { x, y } = await at(ref)
        for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x, y, button: 'left', clickCount: 1 })
        await wc().executeJavaScript(`document.activeElement && document.activeElement.select && document.activeElement.select()`)
        await wc().insertText(value)
        if (submit) await press('Enter')
        return withSnapshot(`Typed into ${ref}`)
      },
      async key(key) { await press(key); return withSnapshot(`Pressed ${key}`) },
      async screenshot() { await settle(); return (await wc().capturePage()).toPNG().toString('base64') },
      async wait({ time, text }) {
        if (time) await sleep(time * 1000)
        if (text) { for (let i = 0; i < 60; i++) { if (await wc().executeJavaScript(`document.body && document.body.innerText.includes(${JSON.stringify(text)})`)) break; await sleep(500) } }
        return withSnapshot('Waited')
      },
    }
  }

  return {
    page,
    /** One picture of the bot's page (JPEG, base64) with its address and size; `null` until the bot has opened a page. */
    async view(id) {
      const w = pages.get(id)
      if (!w || w.isDestroyed() || !w.webContents.getURL()) return null
      const image = await w.webContents.capturePage()
      const size = image.getSize()
      return { data: image.toJPEG(70).toString('base64'), url: w.webContents.getURL(), title: w.webContents.getTitle(), width: size.width, height: size.height }
    },
    /** The window of one bot or chat, for the pane (undefined until the bot has opened a page). */
    window: (id) => pages.get(id),
    /** Ends every page (the app is quitting). */
    closeAll() { for (const w of pages.values()) if (!w.isDestroyed()) w.destroy(); pages.clear() },
    session,
  }
}
