import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createShareWindows, SOCKET_PATH } from '../share-windows.mjs'

function setup({ home = 'srv', shareWindows = null, reach = { ok: true } } = {}) {
  let settings = { home, shareWindows, deviceId: null }
  const opened = []
  let hooks
  let closed = 0
  const servers = { srv: { id: 'srv', name: 'Office', url: 'https://office.test' }, two: { id: 'two', name: 'Lab', url: 'https://lab.test' } }
  const share = createShareWindows({
    electron: {}, userData: '/x', name: 'Büro', settings: () => settings, save: (c) => { settings = { ...settings, ...c } },
    connections: { get: (id) => servers[id], key: (id) => `key-${id}`, reach: async () => reach },
    home: { id: () => settings.home, isServer: () => settings.home !== 'local' }, words: () => 'It is another server now.', onChange() {},
    load: async () => ({ createKeep: () => ({}), createSharing: async (o) => { hooks = o; return { open: (to) => opened.push(to), show() {}, stop() {}, close() { closed += 1 } } } }),
  })
  return { share, opened, settings: () => settings, set: (c) => { settings = { ...settings, ...c } }, hooks: () => hooks, closed: () => closed }
}

test('it is off until turned on, and then goes to the home server with the key saved for it', async () => {
  const t = setup()
  await t.share.follow()
  assert.equal(t.opened.length, 0)
  assert.equal(t.share.state().on, false)
  assert.deepEqual(await t.share.set(true), { ok: true })
  const [to] = t.opened
  assert.deepEqual([to.origin, to.path, to.key], ['https://office.test', SOCKET_PATH, 'key-srv'])
  assert.equal(to.headers['x-agentry-device'], t.settings().deviceId)
  assert.equal(await to.before(), undefined)
  assert.equal(t.share.state().on, true)
})

test('the key is not sent to an address that is another server now', async () => {
  const t = setup({ shareWindows: 'srv', reach: { ok: false, error: 'changed' } })
  await t.share.follow()
  assert.equal(await t.opened[0].before(), 'It is another server now.')
})

test('another home gets nothing until it is turned on for it, and this computer as home ends it', async () => {
  const t = setup({ shareWindows: 'srv' })
  await t.share.follow()
  t.set({ home: 'two' })
  await t.share.follow()
  assert.deepEqual([t.closed(), t.opened.length, t.share.state().on], [1, 1, false])
  t.set({ home: 'local' })
  assert.equal(t.share.state(), null)
  assert.ok((await t.share.set(true)).error)
})

test('removed on the server: it is off here, and says why', async () => {
  const t = setup()
  await t.share.set(true)
  t.hooks().onRemoved()
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(t.settings().shareWindows, null)
  assert.match(t.share.state().note, /removed/)
})
