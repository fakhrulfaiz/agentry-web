// The pages behind the browser tools: Electron's own Chromium, one hidden window per chat and one session partition per bot
// (or chat without a bot), so cookies and sign-ins stay between visits and never mix between bots, and two chats of one bot
// never move each other's page. Controlled through scripts and real input events; nothing here opens a debugging port. `electron` is passed in so the rest can be tested without it.
import { allowedUrl } from './browser-mcp.mjs'
import { fileAddress } from './browser-files.mjs'

// Runs in the page, in a script world of its own (the page cannot see or change it): numbers what a person could act on and
// lists it with the visible text, going into shadow roots and frames of the same site. `globalThis.__refs` keeps the elements.
const SNAPSHOT = `(() => {
  const refs = globalThis.__refs = []; const lines = []
  const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return s.display === 'contents' || (r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none') }
  const clean = (t) => (t || '').trim().replace(/\\s+/g, ' ').slice(0, 120)
  const label = (e) => clean(e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].innerText) || e.placeholder || (e.tagName === 'INPUT' ? e.name : e.innerText) || e.alt || e.title)
  const ROLES = ['button', 'link', 'tab', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'checkbox', 'radio', 'switch', 'option', 'combobox', 'textbox']
  const walk = (node, depth) => {
    const kids = node.shadowRoot ? [...node.shadowRoot.children, ...node.children] : node.children
    for (const e of kids) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(e.tagName.toUpperCase()) || !visible(e)) continue
      const tag = e.tagName.toLowerCase(); const role = e.getAttribute('role'); const pad = '  '.repeat(depth)
      if (tag === 'svg') continue
      if (tag === 'iframe' || tag === 'frame') {
        let doc = null; try { doc = e.contentDocument } catch {}
        lines.push(pad + '- frame "' + clean(e.title || e.name) + '"' + (doc ? '' : ' (another site: ' + clean(e.src) + ')'))
        if (doc && doc.body) walk(doc.body, depth + 1)
        continue
      }
      const action = ['a', 'button', 'select', 'textarea', 'summary'].includes(tag) || (tag === 'input' && e.type !== 'hidden') || ROLES.includes(role) || e.isContentEditable
      if (action) {
        refs.push(e)
        const kind = tag === 'input' ? 'input ' + e.type : (role || tag)
        const value = (tag === 'input' && !['password', 'checkbox', 'radio', 'submit', 'button'].includes(e.type)) || tag === 'textarea' ? e.value : ''
        const options = tag === 'select' ? ' options=' + JSON.stringify([...e.options].slice(0, 40).map((o) => clean(o.text))) + ' selected=' + JSON.stringify(clean(e.selectedOptions[0] && e.selectedOptions[0].text)) : ''
        const extra = (tag === 'a' && e.href ? ' -> ' + e.href.slice(0, 300) : '') + (value ? ' value=' + JSON.stringify(clean(value)) : '') + options + (e.checked ? ' [checked]' : '') + (e.disabled ? ' [disabled]' : '')
        lines.push(pad + '- ' + kind + ' "' + (tag === 'select' ? clean(e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].innerText) || e.name) : label(e)) + '"' + extra + ' [ref=e' + refs.length + ']')
      } else if (/^h[1-6]$/.test(tag)) {
        lines.push(pad + '- heading "' + label(e) + '"')
        if (e.children.length) walk(e, depth + 1)
      } else {
        const own = clean([...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' '))
        if (own) lines.push(pad + '- text "' + own + '"')
        walk(e, depth)
      }
    }
  }
  walk(document.body || document.documentElement, 0)
  const MAX = 600
  return lines.slice(0, MAX).join('\\n') + (lines.length > MAX ? '\\n(' + (lines.length - MAX) + ' more lines are not shown)' : '')
})()`

const refIndex = (ref) => { const m = /^e(\d{1,5})$/.exec(String(ref)); return m ? Number(m[1]) - 1 : -1 }
// Where to click: the middle of the element, in the window's coordinates (a frame's own offset is added).
const rectOf = (index) => `(() => { const e = (globalThis.__refs || [])[${index}]; if (!e || !e.isConnected) return null; e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); let x = r.x + r.width / 2, y = r.y + r.height / 2; for (let f = e.ownerDocument.defaultView && e.ownerDocument.defaultView.frameElement; f; f = f.ownerDocument.defaultView.frameElement) { const o = f.getBoundingClientRect(); x += o.x + f.clientLeft; y += o.y + f.clientTop } return { x: Math.round(x), y: Math.round(y) } })()`
const selectIn = (index, values) => `(() => { const e = (globalThis.__refs || [])[${index}]; if (!e || !e.isConnected) return 'gone'; if (e.tagName !== 'SELECT') return 'not-select'; const want = ${JSON.stringify(values)}; const hit = [...e.options].filter((o) => want.includes(o.value) || want.includes(o.text.trim())); if (!hit.length) return 'no-option'; for (const o of e.options) o.selected = hit.includes(o); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 'ok' })()`

const KEYS = { Enter: 'Return', Esc: 'Escape', ArrowDown: 'Down', ArrowUp: 'Up', ArrowLeft: 'Left', ArrowRight: 'Right', ' ': 'Space' }

/** What a page may send through the live view while the person has control: the same few commands as a sandbox browser's. */
export const INPUT_COMMANDS = new Set(['Input.dispatchMouseEvent', 'Input.dispatchKeyEvent', 'Input.insertText', 'Emulation.setDeviceMetricsOverride', 'Emulation.clearDeviceMetricsOverride', 'Page.navigate', 'Page.reload', 'Runtime.evaluate'])

/** The person's address bar and back, forward and reload: a web address only, and only the page's own history as a script. */
export function inputFits(method, params) {
  if (method === 'Page.navigate') return allowedUrl(params?.url)
  if (method === 'Runtime.evaluate') return params?.expression === 'history.back()' || params?.expression === 'history.forward()'
  return true
}
const MODIFIERS = { control: 'control', ctrl: 'control', shift: 'shift', alt: 'alt', meta: 'meta', controlormeta: process.platform === 'darwin' ? 'meta' : 'control' }
const WORLD = 1909 // the snapshot's own script world
const LOAD_MS = 30_000

/** A browser's ordinary name: many sites refuse a visitor that says it is Electron. */
export const plainUserAgent = (text) => text.replace(/\s(?:Electron|Agentry|agentry-desktop)\/\S+/gu, '')

/**
 * @param {{ BrowserWindow: any, session: any }} electron
 * @param {{ idleMs?: number, maxOpen?: number, now?: () => number }} [options] a page nobody used for `idleMs` is closed (its address
 *   is kept and opened again on the next use), and at most `maxOpen` stay open.
 */
export function createBrowserHost(electron, options = {}) {
  const { BrowserWindow, session } = electron
  const idleMs = options.idleMs ?? 10 * 60_000
  const maxOpen = options.maxOpen ?? 12
  const now = options.now ?? Date.now
  /** @type {Map<string, { win: any, used: number, busy: number, url: string, note: string, folder?: string }>} one entry per chat */
  const pages = new Map()
  const prepared = new Set()
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const isOpen = (entry) => entry?.win && !entry.win.isDestroyed()

  /** One saved profile (cookies and sign-ins) per bot or chat. The pages are strangers' pages: they get no permission at all. */
  function profileOf(id) {
    const partition = `persist:agentry-browser-${id}`
    const sess = session.fromPartition(partition)
    if (!prepared.has(partition)) {
      prepared.add(partition)
      sess.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
      sess.setPermissionCheckHandler(() => false)
      sess.setDevicePermissionHandler?.(() => false)
      sess.setUserAgent(plainUserAgent(sess.getUserAgent()))
      // A file is read only for the chat whose folder it is in: also a picture, frame or script that a page asks for.
      sess.webRequest.onBeforeRequest({ urls: ['file://*/*', 'file:///*'] }, (details, callback) => {
        const entry = [...pages.values()].find((one) => isOpen(one) && one.win.webContents.id === details.webContentsId)
        callback({ cancel: !entry || fileAddress(details.url, entry.folder) === undefined })
      })
      // No save dialog on the person's screen and no files written behind their back.
      sess.on('will-download', (event, item, wc) => {
        event.preventDefault()
        for (const entry of pages.values()) if (isOpen(entry) && entry.win.webContents === wc) entry.note = `The page offered a file (${item.getFilename()}); this browser does not download files.`
      })
    }
    return partition
  }

  function open(entry, profile) {
    const win = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { partition: profileOf(profile), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, disableDialogs: true } })
    const wc = win.webContents
    wc.setAudioMuted(true)
    // Web addresses, and files of the chat's folder from a page that is one itself; also when a page redirects or opens a window. No new windows (the page opens in place).
    const fits = (url) => allowedUrl(url) || (wc.getURL().startsWith('file:') && fileAddress(url, entry.folder) !== undefined)
    wc.setWindowOpenHandler(({ url }) => { if (fits(url)) setImmediate(() => { if (!wc.isDestroyed()) wc.loadURL(url).catch(() => {}) }); return { action: 'deny' } })
    const guard = (event, url) => { if (!fits(url)) event.preventDefault() }
    wc.on('will-navigate', guard)
    wc.on('will-redirect', guard)
    wc.on('will-prevent-unload', (event) => event.preventDefault()) // "Leave this page?" never keeps the agent on a page
    wc.on('select-client-certificate', (event, _url, _list, callback) => { event.preventDefault(); callback() })
    wc.on('login', (event) => event.preventDefault())
    wc.on('render-process-gone', () => { if (!win.isDestroyed()) win.destroy() })
    const remember = () => { if (fits(wc.getURL())) entry.url = wc.getURL() }
    wc.on('did-navigate', remember)
    wc.on('did-navigate-in-page', remember)
    return win
  }

  /** Closes what nobody used for a while; with too many open, the longest unused first. A page in use is never closed. */
  function tidy() {
    const free = [...pages.values()].filter((entry) => isOpen(entry) && entry.busy === 0).sort((a, b) => a.used - b.used)
    let extra = [...pages.values()].filter(isOpen).length - maxOpen
    for (const entry of free) {
      if (now() - entry.used < idleMs && extra <= 0) continue
      entry.win.destroy()
      extra -= 1
    }
  }
  const timer = setInterval(tidy, Math.min(idleMs, 60_000))
  timer.unref?.()

  const entryOf = (id) => {
    let entry = pages.get(id)
    if (!entry) { entry = { win: null, used: now(), busy: 0, url: '', note: '', queue: Promise.resolve() }; pages.set(id, entry) }
    return entry
  }

  /** The tools of one chat's page. `profile` is whose sign-ins it uses: a bot's chats share them but each has its own page. */
  function page(id, profile = id, folder = undefined) {
    const entry = entryOf(id)
    entry.folder = folder
    const wc = () => entry.win.webContents
    const inPage = (code) => wc().executeJavaScriptInIsolatedWorld(WORLD, [{ code }])
    const settle = async () => { for (let i = 0; i < 40 && wc().isLoading(); i++) await sleep(100); await sleep(150) }
    // A hidden window hands out the picture it drew last, which can be from before the last scroll: have it draw again first.
    const drawn = () => { wc().invalidate?.(); return Promise.race([inPage('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))').catch(() => {}), sleep(1000)]) }
    const load = async (url) => {
      let late
      const limit = new Promise((resolve) => { late = setTimeout(() => { wc().stop(); resolve() }, LOAD_MS) })
      try { await Promise.race([wc().loadURL(url), limit]) } catch (error) {
        // ERR_ABORTED: the page went on to another address by itself. A file fails the load just before its download is announced.
        if (error?.code === 'ERR_FAILED' && !entry.note) await sleep(250)
        if (error?.code !== 'ERR_ABORTED' && error?.errno !== -3 && !entry.note) throw new Error(`Could not open ${url}: ${error?.code ?? error?.message ?? 'it did not answer'}`)
      } finally { clearTimeout(late) }
    }
    const ready = async () => {
      if (isOpen(entry)) return
      entry.win = open(entry, profile)
      if (entry.url) await load(entry.url).catch(() => {})
      tidy()
    }
    const withSnapshot = async (text) => {
      await settle()
      const note = entry.note; entry.note = ''
      return `${text}\nPage URL: ${wc().getURL() || 'no page is open'}\nPage title: ${wc().getTitle()}${note ? `\n${note}` : ''}\n${wc().getURL() ? await inPage(SNAPSHOT) : ''}`
    }
    const at = async (ref) => {
      const index = refIndex(ref)
      const point = index < 0 ? null : await inPage(rectOf(index))
      if (!point) throw new Error(`No element with ref ${ref}: take a new snapshot.`)
      return point
    }
    const mouse = ({ x, y }) => { for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x, y, button: 'left', clickCount: 1 }) }
    const press = (combo) => {
      const parts = combo.length > 1 ? combo.split('+') : [combo]
      const key = parts.pop() || '+'
      const modifiers = parts.map((p) => MODIFIERS[p.toLowerCase()]).filter(Boolean)
      const keyCode = KEYS[key] ?? key
      wc().sendInputEvent({ type: 'keyDown', keyCode, modifiers })
      if (key.length === 1 && !modifiers.some((m) => m !== 'shift')) wc().sendInputEvent({ type: 'char', keyCode: key, modifiers })
      if (key === 'Enter') wc().sendInputEvent({ type: 'char', keyCode: '\r' })
      wc().sendInputEvent({ type: 'keyUp', keyCode, modifiers })
    }
    // One thing at a time on a page, so two calls never act on each other's refs.
    const step = (fn) => (...args) => {
      const run = async () => {
        entry.busy += 1; entry.used = now()
        try { await ready(); return await fn(...args) } finally { entry.busy -= 1; entry.used = now() }
      }
      const result = entry.queue.then(run, run)
      entry.queue = result.catch(() => {})
      return result
    }
    return {
      navigate: step(async (url) => { entry.note = ''; await load(url); return withSnapshot(`Opened ${url}`) }),
      back: step(async () => { const can = wc().navigationHistory.canGoBack(); if (can) wc().navigationHistory.goBack(); return withSnapshot(can ? 'Went back' : 'There is no earlier page') }),
      snapshot: step(() => withSnapshot('Snapshot')),
      click: step(async (ref) => { mouse(await at(ref)); return withSnapshot(`Clicked ${ref}`) }),
      type: step(async (ref, value, submit) => {
        mouse(await at(ref))
        await inPage(`(() => { let e = document.activeElement; while (e && ((e.shadowRoot && e.shadowRoot.activeElement) || (e.contentDocument && e.contentDocument.activeElement))) e = (e.shadowRoot && e.shadowRoot.activeElement) || e.contentDocument.activeElement; if (!e) return; if (e.select) e.select(); else if (e.isContentEditable) e.ownerDocument.getSelection().selectAllChildren(e) })()`)
        if (value) await wc().insertText(value); else press('Backspace')
        if (submit) press('Enter')
        return withSnapshot(`Typed into ${ref}`)
      }),
      select: step(async (ref, values) => {
        const index = refIndex(ref)
        const said = index < 0 ? 'gone' : await inPage(selectIn(index, values))
        if (said === 'not-select') throw new Error(`${ref} is not a drop-down list: click it instead.`)
        if (said === 'no-option') throw new Error(`${ref} has no option ${values.join(', ')}.`)
        if (said !== 'ok') throw new Error(`No element with ref ${ref}: take a new snapshot.`)
        return withSnapshot(`Chose ${values.join(', ')} in ${ref}`)
      }),
      key: step(async (key) => { press(key); return withSnapshot(`Pressed ${key}`) }),
      screenshot: step(async () => { await settle(); await drawn(); return (await wc().capturePage()).toPNG().toString('base64') }),
      wait: step(async ({ time, text }) => {
        if (time) await sleep(time * 1000)
        let found = true
        if (text) { found = false; for (let i = 0; i < 60 && !found; i++) { found = await inPage(`!!document.body && document.body.innerText.includes(${JSON.stringify(text)})`); if (!found) await sleep(500) } }
        return withSnapshot(found ? 'Waited' : `The text "${text}" did not appear in 30 seconds.`)
      }),
    }
  }

  return {
    page,
    /** One picture of a chat's page (JPEG, base64) with its address and size; `null` until it has opened a page. Watching keeps it open. */
    async view(id) {
      const entry = pages.get(id)
      if (!isOpen(entry) || !entry.win.webContents.getURL()) return null
      entry.used = now()
      const wc = entry.win.webContents
      const image = await wc.capturePage()
      if (image.isEmpty()) return null
      const size = image.getSize()
      // A high-density screen gives a larger picture; the page's own size is what clicks are counted in.
      const [width, height] = entry.size ?? entry.win.getContentSize()
      return { data: (size.width > 1280 ? image.resize({ width: 1280 }) : image).toJPEG(70).toString('base64'), url: wc.getURL(), title: wc.getTitle(), width, height }
    },
    /** The person's mouse and keys while they have control (the API checks who has it). Anything but the known commands is ignored. */
    async input(id, commands) {
      const entry = pages.get(id)
      if (!isOpen(entry)) return false
      entry.used = now()
      const { debugger: link } = entry.win.webContents
      if (!link.isAttached()) link.attach('1.3')
      for (const { method, params } of commands) {
        if (!INPUT_COMMANDS.has(method) || !inputFits(method, params)) continue
        if (method === 'Emulation.setDeviceMetricsOverride') entry.size = [params.width, params.height]
        if (method === 'Emulation.clearDeviceMetricsOverride') entry.size = undefined
        await link.sendCommand(method, params ?? {})
      }
      return true
    },
    /** How many pages are open now. */
    count: () => [...pages.values()].filter(isOpen).length,
    tidy,
    /** Ends every page (the app is quitting). */
    closeAll() { clearInterval(timer); for (const entry of pages.values()) if (isOpen(entry)) entry.win.destroy(); pages.clear() },
  }
}
