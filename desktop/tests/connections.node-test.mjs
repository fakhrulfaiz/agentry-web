import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LOCAL_ID, checkKeyShape, connectionMessage, createConnections, failureKind, parseServerUrl, partitionFor, probeServer, versionBehind } from '../connections.mjs'

const SID = '3f2b7a1e-5c4d-4e8f-9a6b-0d1e2f3a4b5c'
const SID2 = '9a8b7c6d-1111-4222-8333-444455556666'
const KEY = `agk_${'a'.repeat(43)}`

const memory = () => { const m = new Map(); return { get: (n) => m.get(n), set: (n, v) => m.set(n, v), delete: (n) => m.delete(n), has: (n) => m.has(n), m } }
const json = (status, body, init = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' }, ...init })
const descriptor = (over = {}) => json(200, { object: 'agentry.server', data: { id: SID, label: 'Office', version: '0.8.0', capabilities: { descriptor: 1, auth: { apiKey: true }, features: { bots: true }, ...over.capabilities }, ...over.data } })

/** A fake server: descriptor public, features needs the key. */
const fakeServer = ({ id = SID, keys = [KEY], status } = {}) => async (url, init) => {
  const path = new URL(url).pathname
  if (path === '/v1/agents/server') return descriptor({ data: { id } })
  if (path === '/v1/agents/features') {
    if (status) return json(status, {})
    return keys.some((k) => init.headers.authorization === `Bearer ${k}`) ? json(200, { object: 'agentry.features', data: { bots: { enabled: true } } }) : json(401, {})
  }
  return json(404, {})
}
const store = (fetch, extra = {}) => {
  const secrets = memory()
  const dir = mkdtempSync(join(tmpdir(), 'agentry-conn-'))
  let n = 0
  return { dir, secrets, conns: createConnections({ dir, secrets, fetch, id: () => `c${++n}`, ...extra }) }
}

test('addresses: https, loopback and *.ts.net over http are allowed; other plain http, credentials and junk are not', () => {
  assert.deepEqual(parseServerUrl('agentry.example.com'), { url: 'https://agentry.example.com', host: 'agentry.example.com' })
  assert.deepEqual(parseServerUrl('https://a.example.com:8443/v1/'), { url: 'https://a.example.com:8443', host: 'a.example.com:8443' })
  assert.deepEqual(parseServerUrl('https://a.example.com/team/v1?x=1#y'), { url: 'https://a.example.com/team', host: 'a.example.com' })
  assert.equal(parseServerUrl('http://127.0.0.1:3080').url, 'http://127.0.0.1:3080')
  assert.equal(parseServerUrl('http://localhost:3080/').url, 'http://localhost:3080')
  assert.equal(parseServerUrl('http://[::1]:3080').url, 'http://[::1]:3080')
  assert.equal(parseServerUrl('http://box.tail1234.ts.net:3080').url, 'http://box.tail1234.ts.net:3080')
  for (const bad of ['http://192.168.1.5:3080', 'http://10.0.0.2', 'http://100.64.0.1', 'http://agentry.local', 'http://example.com', 'http://127.0.0.1.evil.com', 'http://evil.ts.net.example.com']) {
    assert.equal(parseServerUrl(bad).error, 'insecure', bad)
  }
  assert.equal(parseServerUrl('https://me:pw@a.example.com').error, 'url-credentials')
  assert.equal(parseServerUrl('ftp://a.example.com').error, 'invalid-url')
  assert.equal(parseServerUrl('').error, 'invalid-url')
  assert.equal(parseServerUrl('https://').error, 'invalid-url')
})

test('a pasted address or token in the key box is named', () => {
  assert.equal(checkKeyShape('').error, 'key-empty')
  assert.equal(checkKeyShape('https://x.example.com').error, 'key-is-url')
  assert.equal(checkKeyShape('eyJhbGciOi.eyJzdWIiOiIx.sig').error, 'key-is-token')
  assert.deepEqual(checkKeyShape(`  ${KEY} `), { key: KEY })
})

test('network errors are sorted: dns, certificate, refused, timeout', () => {
  const e = (code, name = 'TypeError') => Object.assign(new TypeError('fetch failed', { cause: { code } }), { name })
  assert.equal(failureKind(e('ENOTFOUND')), 'dns')
  assert.equal(failureKind(e('CERT_HAS_EXPIRED')), 'certificate')
  assert.equal(failureKind(e('DEPTH_ZERO_SELF_SIGNED_CERT')), 'certificate')
  assert.equal(failureKind(e('ERR_TLS_CERT_ALTNAME_INVALID')), 'certificate')
  assert.equal(failureKind(e('ECONNREFUSED')), 'refused')
  assert.equal(failureKind(e('UND_ERR_CONNECT_TIMEOUT')), 'timeout')
  assert.equal(failureKind(Object.assign(new Error('x'), { name: 'TimeoutError' })), 'timeout')
})

test('add reports each reason: unreachable, not Agentry, old server, own API, Keycloak only, 401, 403', async () => {
  const probe = (fetch, key = KEY, own) => probeServer({ url: 'https://s.example.com', key, fetch, own })
  assert.equal((await probe(async () => { throw Object.assign(new TypeError('x'), { cause: { code: 'ENOTFOUND' } }) })).error, 'dns')
  assert.equal((await probe(async () => json(200, { hello: 1 }))).error, 'not-agentry')
  assert.equal((await probe(async () => new Response('<html>', { status: 200 }))).error, 'not-agentry')
  assert.equal((await probe(async () => json(404, { error: { code: 'resource_not_found', message: 'x' } }))).error, 'needs-update')
  assert.equal((await probe(async () => json(404, {}))).error, 'not-agentry')
  assert.equal((await probe(fakeServer(), KEY, { serverId: SID })).error, 'own-api')
  assert.equal((await probeServer({ url: 'http://127.0.0.1:5000', key: KEY, fetch: fakeServer(), own: { apiUrl: 'http://127.0.0.1:5000' } })).error, 'own-api')
  assert.equal((await probe(async () => descriptor({ capabilities: { auth: { apiKey: false } } }))).error, 'keycloak-only')
  assert.equal((await probe(fakeServer({ keys: [] }))).error, 'key-rejected')
  assert.equal((await probe(fakeServer({ status: 403 }))).error, 'key-not-allowed')
  assert.equal((await probe(fakeServer({ status: 500 }))).error, 'server-error')
  const ok = await probe(fakeServer())
  assert.deepEqual([ok.ok, ok.serverId, ok.label, ok.version], [true, SID, 'Office', '0.8.0'])
  assert.match(connectionMessage('key-rejected'), /rejected/)
})

test('Local is always there and cannot be removed', async () => {
  const { conns } = store(fakeServer())
  assert.deepEqual(conns.list().map((c) => c.id), [LOCAL_ID])
  assert.equal(conns.active().id, LOCAL_ID)
  assert.equal(conns.remove(LOCAL_ID), false)
  assert.equal(conns.list().length, 1)
})

test('the key is stored in secrets and never in connections.json; identity is pinned; the same server is not added twice', async () => {
  const { conns, secrets, dir } = store(fakeServer())
  const added = await conns.add({ name: ' Work ', url: 'https://s.example.com/v1', key: KEY })
  assert.equal(added.connection.name, 'Work')
  assert.equal(added.connection.serverId, SID)
  assert.equal(added.connection.url, 'https://s.example.com')
  assert.equal(secrets.get(`connection:${added.connection.id}`), KEY)
  assert.equal(readFileSync(join(dir, 'connections.json'), 'utf8').includes(KEY), false)
  assert.equal(JSON.stringify(conns.list()).includes(KEY), false)
  assert.equal((await conns.add({ name: 'Again', url: 'https://other-name.example.com', key: KEY })).error, 'duplicate')
  assert.equal(partitionFor(added.connection.id), `persist:conn-${added.connection.id}`)
})

test('the list and the active choice survive a restart; removing the active one goes back to Local and drops the key', async () => {
  const { conns, secrets, dir } = store(fakeServer())
  const { connection } = await conns.add({ name: 'W', url: 'https://s.example.com', key: KEY })
  conns.setActive(connection.id)
  const again = createConnections({ dir, secrets, fetch: fakeServer() })
  assert.equal(again.active().id, connection.id)
  assert.equal(again.key(connection.id), KEY)
  assert.equal(again.remove(connection.id), true)
  assert.equal(again.active().id, LOCAL_ID)
  assert.equal(secrets.has(`connection:${connection.id}`), false)
})

test('a saved address that now answers as another server is refused, also when re-keying', async () => {
  let id = SID
  const fetch = async (url, init) => fakeServer({ id })(url, init)
  const { conns } = store(fetch)
  const { connection } = await conns.add({ name: 'W', url: 'https://s.example.com', key: KEY })
  assert.equal((await conns.check(connection.id)).ok, true)
  id = SID2
  assert.equal((await conns.check(connection.id)).error, 'different-server')
  assert.equal((await conns.rekey(connection.id, KEY)).error, 'different-server')
})

test('a rejected key can be replaced; the status check says key-rejected', async () => {
  const NEW = `agk_${'b'.repeat(43)}`
  let keys = [KEY]
  const { conns } = store((url, init) => fakeServer({ keys })(url, init))
  const { connection } = await conns.add({ name: 'W', url: 'https://s.example.com', key: KEY })
  keys = [NEW]
  assert.equal((await conns.check(connection.id)).error, 'key-rejected')
  assert.equal((await conns.rekey(connection.id, KEY)).error, 'key-rejected')
  assert.ok((await conns.rekey(connection.id, NEW)).connection)
  assert.equal((await conns.check(connection.id)).ok, true)
})

test('a server older than the app warns; an unknown version never does', () => {
  assert.equal(versionBehind('0.6.9', '0.7.0'), true)
  assert.equal(versionBehind('0.7.3', '0.7.0'), false)
  assert.equal(versionBehind('1.0.0', '0.9.0'), false)
  assert.equal(versionBehind('unknown', '0.7.0'), false)
  assert.equal(versionBehind(undefined, '0.7.0'), false)
})
