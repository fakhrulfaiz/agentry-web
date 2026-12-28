// The one window. It shows a status page while Agentry starts, then the web app at the loopback address, and an
// overlay over the app while a child restarts (never a blank page). Navigation stays on the app's own origin;
// other links open in the system browser.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const OVERLAY = (text) => `(() => {
  let el = document.getElementById('agentry-reconnect')
  if (!el) {
    el = document.createElement('div')
    el.id = 'agentry-reconnect'
    el.setAttribute('role', 'status')
    el.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:rgba(0,0,0,.45);color:#fff;font:600 15px system-ui,sans-serif'
    document.documentElement.appendChild(el)
  }
  el.textContent = ${JSON.stringify(text)}
})()`
/** A thin bar in the connection's colour along the top, so the active connection is never in doubt. */
const BAR = (color) => `(() => {
  let el = document.getElementById('agentry-connection-bar')
  if (!el) { el = document.createElement('div'); el.id = 'agentry-connection-bar'; el.style.cssText = 'position:fixed;top:0;left:0;right:0;height:3px;z-index:2147483646;pointer-events:none'; document.documentElement.appendChild(el) }
  el.style.background = ${JSON.stringify(color)}
})()`
const NOTICE = (text) => `(() => {
  const el = document.createElement('div')
  el.setAttribute('role', 'status')
  el.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:8px;background:#1f2937;color:#fff;font:500 13px system-ui,sans-serif'
  el.textContent = ${JSON.stringify(text)}
  document.documentElement.appendChild(el)
  setTimeout(() => el.remove(), 8000)
})()`
export const DOT_COLORS = { gray: '#6b7280', blue: '#2563eb', green: '#16a34a', orange: '#ea580c', purple: '#9333ea', pink: '#db2777', teal: '#0d9488' }
/** The longest the window waits for the other place's page before it is shown anyway. */
const SWAP_MS = 10_000
const REMOVE_OVERLAY = "document.getElementById('agentry-reconnect')?.remove()"

/**
 * @param {{ BrowserWindow: any, shell: any, webUrl: string, preload?: string, pagesDir: string, icon?: string,
 *   onClose(event: any): void, show?: boolean, beforeApp?: () => Promise<void>, needsApi?: () => boolean }} deps
 */
export function createWindowController(deps) {
  const origin = new URL(deps.webUrl).origin
  let win = null
  let mode = 'status' // status | welcome | app | connections | down (home, a server, does not answer)
  let state = { api: 'starting', web: 'waiting' }
  let welcomeOptions = {}
  let partition = deps.partition // one browser session per connection (`persist:conn-<id>`)
  let identity = { title: deps.title ?? 'Agentry', color: null }
  let notice = ''
  const pageUrl = (name) => pathToFileURL(join(deps.pagesDir, name)).href

  /** While a server is shown, this computer's own API does not matter: it may sleep, start or stop. */
  const needsApi = () => deps.needsApi?.() !== false
  const allUp = () => state.web === 'up' && (state.api === 'up' || !needsApi())
  const isOurPage = (url) => url.startsWith('file://')

  function render() {
    if (!win || win.isDestroyed()) return
    const wc = win.webContents
    if (mode === 'connections' || mode === 'down') return
    if (mode === 'app') {
      if (allUp()) wc.executeJavaScript(REMOVE_OVERLAY).catch(() => {})
      else wc.executeJavaScript(OVERLAY((state.api === 'failed' && needsApi()) || state.web === 'failed' ? 'Cannot start' : 'Reconnecting')).catch(() => {})
    } else if (mode === 'status') {
      if (allUp()) enterApp()
      else wc.executeJavaScript(`window.__setState?.(${JSON.stringify(state)})`).catch(() => {})
    }
    if (mode === 'app') decorate(wc)
  }

  /** Signs in (when the caller gave a way to), then shows the web app. */
  function enterApp() {
    mode = 'app'
    Promise.resolve(deps.beforeApp?.()).catch(() => true).then((go) => {
      if (!win || win.isDestroyed()) return
      if (go === false) { mode = 'connections'; return win.webContents.loadFile(join(deps.pagesDir, 'connections.html')) }
      return win.webContents.loadURL(deps.webUrl)
    }).catch(() => {})
  }

  /** The colour bar (server connections) and a one-time notice, once the app page has loaded. */
  function decorate(wc) {
    if (identity.color) wc.executeJavaScript(BAR(identity.color)).catch(() => {})
    if (notice) { const text = notice; notice = ''; wc.executeJavaScript(NOTICE(text)).catch(() => {}) }
  }

  function create({ isHidden = false } = {}) {
    win = new deps.BrowserWindow({
      width: 1280, height: 860, minWidth: 720, minHeight: 520, show: !isHidden && deps.show !== false, title: identity.title,
      icon: deps.icon,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: deps.preload, spellcheck: false, ...(partition ? { partition } : {}) },
    })
    win.setMenuBarVisibility(false)
    const wc = win.webContents
    win.on('close', deps.onClose)
    win.on('closed', () => { win = null })
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) deps.shell.openExternal(url)
      return { action: 'deny' }
    })
    const guard = (event, url) => {
      if (isOurPage(url) || new URL(url).origin === origin) return
      event.preventDefault()
      if (/^https?:/.test(url)) deps.shell.openExternal(url)
    }
    wc.on('will-navigate', guard)
    wc.on('will-redirect', guard)
    wc.on('page-title-updated', (event) => event.preventDefault()) // the title names the connection, not the page
    wc.on('did-finish-load', render)
    wc.on('did-fail-load', (_e, _code, _desc, url, isMainFrame) => {
      if (!isMainFrame || isOurPage(url)) return
      // The web server is not answering: show the status page and come back when it does.
      mode = 'status'
      wc.loadFile(join(deps.pagesDir, 'status.html')).catch(() => {})
    })
    if (mode === 'connections') wc.loadFile(join(deps.pagesDir, 'connections.html'))
    else if (mode === 'down') wc.loadFile(join(deps.pagesDir, 'home-down.html'))
    else if (mode === 'welcome') wc.loadFile(join(deps.pagesDir, '..', 'firstrun', 'index.html'), welcomeOptions)
    else if (allUp()) enterApp()
    else { mode = 'status'; wc.loadFile(join(deps.pagesDir, 'status.html')) }
    return win
  }

  return {
    get: () => (win && !win.isDestroyed() ? win : null),
    create,
    setState(next) { state = next; render() },
    /**
     * Shows the first-run page instead of the app. `query` goes to the page: `folder` is the workspace folder shown
     * in its second step; `only=key` shows the model key step alone.
     */
    showWelcome(query = {}) {
      mode = 'welcome'
      welcomeOptions = { query }
      if (win) win.webContents.loadFile(join(deps.pagesDir, '..', 'firstrun', 'index.html'), welcomeOptions)
    },
    /** Leaves the first-run page for the status page or the app. */
    leaveWelcome() { mode = 'status'; if (win) win.webContents.loadFile(join(deps.pagesDir, 'status.html')) },
    pageUrl,
    /**
     * The window for another connection: a new window in that connection's session, in the same place, replacing the old.
     * The old one stays in view until the new one has its page, so switching shows no start page in between.
     */
    async rebuild(next) {
      partition = next.partition
      identity = { title: next.title, color: next.color ?? null }
      if (next.notice) notice = next.notice
      if (!win) return
      const old = win
      old.removeAllListeners('close')
      old.removeAllListeners('closed')
      win = null
      mode = mode === 'connections' ? 'connections' : 'status'
      const fresh = create({ isHidden: true })
      if (mode === 'app') {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, SWAP_MS)
          const done = () => { clearTimeout(timer); resolve() }
          fresh.webContents.once('did-finish-load', done)
          fresh.webContents.once('did-fail-load', done)
          fresh.once('closed', done)
        })
      }
      // Closed or hidden while waiting: the new one stays out of view too.
      const visible = !old.isDestroyed() && old.isVisible()
      if (!fresh.isDestroyed() && !old.isDestroyed()) {
        fresh.setBounds(old.getNormalBounds?.() ?? old.getBounds())
        if (visible && old.isMaximized?.()) fresh.maximize()
        if (visible) fresh.show()
      }
      if (!old.isDestroyed()) old.destroy()
    },
    setNotice(text) { notice = text },
    /** The manage-servers page instead of the app; `leaveConnections` goes back. */
    showConnections() { mode = 'connections'; if (win) win.webContents.loadFile(join(deps.pagesDir, 'connections.html')) },
    leaveConnections() { mode = 'status'; if (win) win.webContents.loadFile(join(deps.pagesDir, 'status.html')) },
    /** Home is a server that does not answer: says so, instead of the app or another place's chats. */
    showDown() { mode = 'down'; if (win) win.webContents.loadFile(join(deps.pagesDir, 'home-down.html')) },
    setIdentity(next) { identity = { title: next.title, color: next.color ?? null }; win?.setTitle(identity.title) },
  }
}
