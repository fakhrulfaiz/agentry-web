import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LOCAL_ID, createConnections } from '../connections.mjs'
import { registerConnectionsIpc, CHANNELS } from '../connections-ipc.mjs'
import { dotPng } from '../dots.mjs'
import { createManager, titleFor } from '../manager.mjs'
import { ALLOWED_PERMISSIONS, applyPermissions, createSessionGuard } from '../sessions.mjs'
import { SignInError } from '../signin.mjs'

const SID = '3f2b7a1e-5c4d-4e8f-9a6b-0d1e2f3a4b5c'
const KEY = `agk_${'a'.repeat(43)}`
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
let keys = [KEY]
let down = false
const hosted = async (url, init) => {
  if (down) throw Object.assign(new TypeError('x'), { cause: { code: 'ECONNREFUSED' } })
  const path = new URL(url).pathname
  if (path === '/v1/agents/server') return json(200, { object: 'agentry.server', data: { id: SID, label: 'Office', version: '0.8.0', capabilities: { auth: { apiKey: true } } } })
  if (path === '/v1/agents/features') return keys.some((k) => init.headers.authorization === `Bearer ${k}`) ? json(200, { data: {} }) : json(401, {})
  if (path === '/v1/bots') return json(200, { data: [{}, {}] })
  return json(404, {})
}

const managers = []
after(() => { for (const m of managers) m.stop() })

function rig({ signIn } = {}) {
  const secrets = new Map()
  const store = { get: (n) => secrets.get(n), set: (n, v) => secrets.set(n, v), delete: (n) => secrets.delete(n) }
  const connections = createConnections({ dir: mkdtempSync(join(tmpdir(), 'agentry-mgr-')), secrets: store, fetch: hosted })
  const log = []
  const handle = { webUrl: 'http://127.0.0.1:1', apiUrl: 'http://127.0.0.1:2', key: 'agk_local', launchToken: 'tok', switchApi: async (u) => { log.push(['api', u]) } }
  const windows = { rebuild: (n) => log.push(['window', n.partition, n.title, n.color]), showConnections: () => log.push(['connections']), leaveConnections: () => log.push(['leave']) }
  const cleared = []
  const manager = createManager({
    connections, handle, windows, fetch: hosted, colors: { gray: '#666', blue: '#00f' },
    cookies: (p) => ({ set: async () => {}, p }), prepare: (p, place) => log.push(['prepare', p, place]), clearPartition: async (p) => { cleared.push(p) },
    signIn: signIn ?? (async (args) => { log.push(['signin', args.key, args.headers['x-agentry-launch'], args.headers['x-agentry-place']]) }), appVersion: '0.9.0', onChange: () => log.push(['change']),
  })
  managers.push(manager)
  return { manager, connections, log, cleared }
}

test('switching to a server gives its window the server\'s address, opens its own session and titles the window with it', async () => {
  keys = [KEY]; down = false
  const { manager, connections, log } = rig()
  const added = await manager.add({ name: 'Work', url: 'https://s.example.com', key: KEY })
  assert.equal(added.ok, true)
  const result = await manager.select(added.id)
  assert.equal(result.result, 'switched')
  assert.deepEqual(log.filter((l) => ['api', 'window', 'prepare'].includes(l[0])), [
    ['api', 'https://s.example.com'], ['prepare', `persist:conn-${added.id}`, 'https://s.example.com'], ['window', `persist:conn-${added.id}`, 'Agentry - Work (s.example.com)', '#00f'],
  ])
  assert.equal(connections.active().id, added.id)
  assert.equal(manager.tooltip(), 'Agentry - Work (s.example.com)')
  // The window signs in with that connection's key, over the capability header, never the local key.
  log.length = 0
  assert.equal(await manager.signInActive(), true)
  assert.deepEqual(log, [['signin', KEY, 'tok', 'https://s.example.com']])
  const back = await manager.select(LOCAL_ID)
  assert.equal(back.result, 'switched')
  assert.deepEqual(log.filter((l) => l[0] === 'api').at(-1), ['api', null])
  assert.equal(titleFor(connections.active()), 'Agentry - This computer')
})

test('a server that is down is not switched to: the window and the web child stay as they are', async () => {
  keys = [KEY]; down = false
  const { manager, log } = rig()
  const { id } = await manager.add({ name: 'Work', url: 'https://s.example.com', key: KEY })
  log.length = 0
  down = true
  const result = await manager.select(id)
  assert.equal(result.result, 'unreachable')
  assert.deepEqual(log.filter((l) => l[0] === 'api' || l[0] === 'window'), [])
  assert.match((await manager.state()).failed[id], /refused/)
  // Local still works.
  assert.equal((await manager.select(LOCAL_ID)).result, 'switched')
})

test('a rejected key shows the connections page and the state says key rejected; a new key fixes it', async () => {
  keys = [KEY]; down = false
  const { manager, log } = rig({ signIn: async () => { throw new SignInError('key-rejected', 401) } })
  const { id } = await manager.add({ name: 'Work', url: 'https://s.example.com', key: KEY })
  await manager.select(id)
  keys = ['agk_' + 'b'.repeat(43)]
  assert.equal(await manager.signInActive(), false)
  assert.ok(log.some((l) => l[0] === 'connections'))
  await new Promise((r) => setTimeout(r, 50))
  const row = (await manager.state()).connections.find((c) => c.id === id)
  assert.deepEqual([row.state, row.reason, row.bots], ['blocked', 'key-rejected', 2])
  assert.equal((await manager.rekey(id, KEY)).error, 'key-rejected')
  assert.equal((await manager.rekey(id, 'agk_' + 'b'.repeat(43))).ok, true)
})

test('forget removes the entry, its key and its browser session, and falls back to Local when it was active', async () => {
  keys = [KEY]; down = false
  const { manager, connections, cleared } = rig()
  const { id } = await manager.add({ name: 'Work', url: 'https://s.example.com', key: KEY })
  await manager.select(id)
  assert.deepEqual(await manager.remove(LOCAL_ID), { error: 'not-allowed' })
  assert.equal((await manager.remove(id)).ok, true)
  assert.deepEqual(cleared, [`persist:conn-${id}`])
  assert.equal(connections.key(id), undefined)
  assert.equal(connections.active().id, LOCAL_ID)
})

test('only the connections page may call the connection calls', async () => {
  const handlers = new Map()
  const calls = []
  const manager = { state: async () => { calls.push('state'); return {} }, add: async (i) => { calls.push(['add', i]); return {} }, rekey: async () => ({}), remove: async () => ({}), select: async () => ({}), leave: () => calls.push('leave') }
  const page = 'file:///app/desktop/pages/connections.html'
  registerConnectionsIpc({ ipcMain: { handle: (c, fn) => handlers.set(c, fn) }, pageUrl: page, manager })
  for (const url of ['http://127.0.0.1:3000/', 'file:///app/desktop/firstrun/index.html', 'file:///app/desktop/pages/connections.html.evil', undefined]) {
    assert.deepEqual(await handlers.get(CHANNELS.add)({ senderFrame: { url } }, { url: 'x', key: 'y' }), { error: 'forbidden' })
  }
  assert.deepEqual(calls, [])
  await handlers.get(CHANNELS.add)({ senderFrame: { url: `${page}?x=1` } }, { name: 'n', url: 'u', key: 'k', extra: 1 })
  await handlers.get(CHANNELS.close)({ senderFrame: { url: page } })
  assert.deepEqual(calls, [['add', { name: 'n', url: 'u', key: 'k', code: '' }], 'leave'])
})

test('sessions: our partitions add the capability header and may reach the ports; any other session is blocked; permissions are an allow-list', () => {
  const made = new Map()
  const fake = (name) => {
    const s = { name, perms: {}, before: [], send: [], webRequest: { onBeforeRequest: (f, fn) => { s.before.push([f, fn]) }, onBeforeSendHeaders: (f, fn) => { s.send.push([f, fn]) } },
      setPermissionRequestHandler: (fn) => { s.perms.request = fn }, setPermissionCheckHandler: (fn) => { s.perms.check = fn }, setDevicePermissionHandler: (fn) => { s.perms.device = fn } }
    made.set(name, s)
    return s
  }
  const listeners = []
  const guard = createSessionGuard({ app: { on: (e, fn) => listeners.push([e, fn]) }, session: { fromPartition: (n) => made.get(n) ?? fake(n) }, ports: [4000, 4001], token: 'T' })
  const stranger = fake('stranger')
  listeners.find((l) => l[0] === 'session-created')[1](stranger)
  let verdict
  stranger.before[0][1]({}, (v) => { verdict = v })
  assert.deepEqual(verdict, { cancel: true })
  assert.deepEqual(stranger.before[0][0].urls, ['http://127.0.0.1:4000/*', 'ws://127.0.0.1:4000/*', 'http://127.0.0.1:4001/*', 'ws://127.0.0.1:4001/*'])
  const ours = guard.own('persist:conn-c1')
  ours.before.at(-1)[1]({}, (v) => { verdict = v })
  assert.deepEqual(verdict, {})
  // The page cannot name another place: whatever it sends under our names is replaced.
  guard.own('persist:conn-c1', 'https://one.example.com')
  ours.send.at(-1)[1]({ requestHeaders: { a: 'b', 'X-Agentry-Place': 'https://evil.example.com' } }, (v) => { verdict = v })
  assert.deepEqual(verdict, { requestHeaders: { a: 'b', 'x-agentry-launch': 'T', 'x-agentry-place': 'https://one.example.com' } })
  ours.send[0][1]({ requestHeaders: { a: 'b' } }, (v) => { verdict = v })
  assert.deepEqual(verdict, { requestHeaders: { a: 'b', 'x-agentry-launch': 'T', 'x-agentry-place': 'https://one.example.com' } })
  assert.deepEqual(ours.send[0][0].urls, ['http://127.0.0.1:4000/*', 'ws://127.0.0.1:4000/*'])
  const answers = {}
  for (const p of ['media', 'geolocation', 'usb', 'hid', 'notifications', 'clipboard-read', 'fullscreen']) ours.perms.request(null, p, (ok) => { answers[p] = ok })
  assert.deepEqual(answers, { media: false, geolocation: false, usb: false, hid: false, notifications: true, 'clipboard-read': true, fullscreen: true })
  assert.equal(ours.perms.check(null, 'camera'), false)
  assert.equal(ours.perms.device(), false)
  assert.deepEqual([...ALLOWED_PERMISSIONS].sort(), ['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'notifications'])
  assert.equal(typeof applyPermissions, 'function')
})

test('the tray dot is a real PNG of the colour', () => {
  const png = dotPng('#ff0000')
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const idat = png.indexOf(Buffer.from('IDAT'))
  const length = png.readUInt32BE(idat - 4)
  const raw = inflateSync(png.subarray(idat + 4, idat + 4 + length))
  const mid = 6 * (1 + 12 * 4) + 1 + 6 * 4
  assert.deepEqual([...raw.subarray(mid, mid + 4)], [255, 0, 0, 255])
  assert.deepEqual([...raw.subarray(1, 5)], [0, 0, 0, 0])
})
