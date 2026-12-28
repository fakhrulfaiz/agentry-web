// The parts of the browser host that need no Electron: who shares what, what is refused, and what gets closed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createBrowserHost, plainUserAgent } from '../browser-host.mjs'

function fakeElectron() {
  const windows = []
  const sessions = new Map()
  class BrowserWindow {
    constructor(options) {
      this.options = options
      const win = this
      this.gone = false
      this.webContents = Object.assign(new EventEmitter(), {
        url: '', setAudioMuted() {}, setWindowOpenHandler(fn) { this.opener = fn }, isDestroyed: () => win.gone, isLoading: () => false, stop() {},
        getURL() { return this.url }, getTitle: () => 'T', insertText: async () => {}, sendInputEvent() {},
        async loadURL(url) { if (url.includes('broken')) throw Object.assign(new Error('x'), { code: 'ERR_CONNECTION_REFUSED', errno: -102 }); this.url = url; this.emit('did-navigate') },
        executeJavaScriptInIsolatedWorld: async () => 'outline',
      })
      windows.push(this)
    }
    isDestroyed() { return this.gone }
    destroy() { this.gone = true }
  }
  const session = { fromPartition(name) {
    if (!sessions.has(name)) sessions.set(name, Object.assign(new EventEmitter(), { webRequest: { onBeforeRequest() {} }, setPermissionRequestHandler(fn) { this.ask = fn }, setPermissionCheckHandler(fn) { this.check = fn }, getUserAgent: () => 'Mozilla/5.0 (X11) Chrome/152.0 Agentry/0.7.0 Electron/44.11.5 Safari/537.36', setUserAgent(text) { this.agent = text } }))
    return sessions.get(name)
  } }
  return { BrowserWindow, session, windows, sessions }
}

test('two chats of one bot share its sign-ins and never its page', async () => {
  const electron = fakeElectron()
  const host = createBrowserHost(electron)
  await Promise.all([host.page('chat1', 'bot').navigate('https://a.test/'), host.page('chat2', 'bot').navigate('https://b.test/')])
  assert.equal(electron.windows.length, 2)
  assert.deepEqual(electron.windows.map((w) => w.options.webPreferences.partition), ['persist:agentry-browser-bot', 'persist:agentry-browser-bot'])
  assert.match(await host.page('chat1', 'bot').snapshot(), /https:\/\/a\.test\//)
  assert.match(await host.page('chat2', 'bot').snapshot(), /https:\/\/b\.test\//)
  host.closeAll()
})

test('a page gets no permission, no dialog, no download, and does not say it is Electron', async () => {
  const electron = fakeElectron()
  const host = createBrowserHost(electron)
  const page = host.page('c')
  await page.navigate('https://a.test/')
  const sess = electron.sessions.get('persist:agentry-browser-c')
  for (const name of ['clipboard-read', 'notifications', 'geolocation', 'media']) {
    let answer; sess.ask(null, name, (v) => { answer = v })
    assert.equal(answer, false); assert.equal(sess.check(null, name), false)
  }
  assert.equal(sess.agent, 'Mozilla/5.0 (X11) Chrome/152.0 Safari/537.36')
  assert.equal(electron.windows[0].options.webPreferences.disableDialogs, true)
  let stopped = false
  sess.emit('will-download', { preventDefault: () => { stopped = true } }, { getFilename: () => 'a.zip' }, electron.windows[0].webContents)
  assert.equal(stopped, true)
  assert.match(await page.snapshot(), /offered a file \(a\.zip\)/)
  assert.doesNotMatch(await page.snapshot(), /offered a file/)
  let blocked = false
  electron.windows[0].webContents.emit('will-navigate', { preventDefault: () => { blocked = true } }, 'file:///etc/passwd')
  assert.equal(blocked, true)
  host.closeAll()
})

test('an address that does not open is an error, not the page that was there before', async () => {
  const host = createBrowserHost(fakeElectron())
  const page = host.page('c')
  await page.navigate('https://a.test/')
  await assert.rejects(page.navigate('https://broken.test/'), /Could not open https:\/\/broken\.test\/: ERR_CONNECTION_REFUSED/)
  assert.match(await page.snapshot(), /a\.test/) // and the queue goes on
  host.closeAll()
})

test('an unused page closes and comes back at its address; too many open closes the longest unused', async () => {
  let time = 0
  const electron = fakeElectron()
  const host = createBrowserHost(electron, { idleMs: 1000, maxOpen: 2, now: () => time })
  await host.page('a').navigate('https://a.test/')
  time = 10; await host.page('b').navigate('https://b.test/')
  time = 20; await host.page('c').navigate('https://c.test/')
  assert.equal(electron.windows[0].gone, true, 'a was the longest unused')
  assert.equal(host.count(), 2)
  time = 5000; host.tidy()
  assert.equal(host.count(), 0)
  assert.match(await host.page('b').snapshot(), /https:\/\/b\.test\//)
  host.closeAll()
})

test('plainUserAgent keeps the rest of the name', () => {
  assert.equal(plainUserAgent('Mozilla/5.0 Chrome/1 Electron/2 Safari/3'), 'Mozilla/5.0 Chrome/1 Safari/3')
})
