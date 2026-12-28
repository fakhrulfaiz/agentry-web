import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { PassThrough } from 'node:stream'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HEADER, attachToken, installGate, readConfigLine, sharedRequest, tokenCheck } from '../capability.mjs'

const guard = join(dirname(fileURLToPath(import.meta.url)), '..', 'guard.mjs')
const TOKEN = 'launch-token-0123456789abcdef'

test('the start-up line is read from stdin, in pieces, and a closed stream fails', async () => {
  const s = new PassThrough()
  const p = readConfigLine(s)
  s.write('{"token":"a')
  s.write('b"}\nignored')
  assert.deepEqual(await p, { token: 'ab' })
  const closed = new PassThrough()
  const q = readConfigLine(closed)
  closed.end()
  await assert.rejects(q, /closed/)
  await assert.rejects(readConfigLine(new PassThrough(), 30), /no start-up/)
})

test('tokenCheck accepts only the exact token', () => {
  const ok = tokenCheck(TOKEN)
  assert.equal(ok({ [HEADER]: TOKEN }), true)
  assert.equal(ok({ [HEADER]: `${TOKEN}x` }), false)
  assert.equal(ok({ [HEADER]: 'x'.repeat(TOKEN.length) }), false)
  assert.equal(ok({}), false)
})

test('the gate refuses requests and upgrades without the token; fetch and http.request add it for listed origins only', async () => {
  const undo = installGate(http, TOKEN)
  const seen = []
  const server = http.createServer((req, res) => { seen.push(req.headers[HEADER]); res.end('ok') })
  server.on('upgrade', (req, socket) => socket.end('HTTP/1.1 101 x\r\n\r\n'))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const origin = `http://127.0.0.1:${server.address().port}`
  const realFetch = globalThis.fetch
  const realRequest = http.request
  const realGet = http.get
  try {
    assert.equal((await fetch(`${origin}/x`)).status, 403)
    assert.equal((await fetch(`${origin}/x`, { headers: { [HEADER]: 'wrong' } })).status, 403)
    assert.equal(seen.length, 0)
    const raw = await new Promise((resolve) => {
      const sock = net.connect(server.address().port, '127.0.0.1', () => sock.write('GET / HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'))
      let data = ''
      sock.on('data', (d) => { data += d }).on('close', () => resolve(data))
    })
    assert.match(raw, /^HTTP\/1.1 403/)

    attachToken({ http, token: TOKEN, origins: [origin] })
    assert.equal((await fetch(`${origin}/x`)).status, 200)
    assert.equal((await fetch(new Request(`${origin}/x`, { headers: { a: 'b' } }))).status, 200)
    const viaRequest = await new Promise((resolve, reject) => {
      http.request(new URL(`${origin}/y`), { method: 'GET', headers: { a: 'b' } }, (res) => { res.resume(); resolve(res.statusCode) }).on('error', reject).end()
    })
    assert.equal(viaRequest, 200)
    const viaGet = await new Promise((resolve) => http.get({ host: '127.0.0.1', port: server.address().port, path: '/z' }, (res) => { res.resume(); resolve(res.statusCode) }))
    assert.equal(viaGet, 200)
    assert.deepEqual(seen, [TOKEN, TOKEN, TOKEN, TOKEN])
    // Another origin gets nothing added.
    const other = http.createServer((req, res) => res.end(String(req.headers[HEADER])))
    undo()
    await new Promise((r) => other.listen(0, '127.0.0.1', r))
    const body = await (await fetch(`http://127.0.0.1:${other.address().port}/`)).text()
    assert.equal(body, 'undefined')
    other.close()
  } finally {
    undo()
    globalThis.fetch = realFetch
    http.request = realRequest
    http.get = realGet
    server.close()
  }
})

test('the guard reads the token from stdin before any code runs, and the token is not in the environment', async () => {
  const child = spawn(process.execPath, ['--import', guard, '-e', `
    const http = require('node:http')
    http.createServer((q, r) => r.end(JSON.stringify({ env: Object.keys(process.env).some((k) => String(process.env[k]).includes(${JSON.stringify(TOKEN)})) }))).listen(0, '127.0.0.1', function () { console.log(this.address().port) })
  `], { env: { AGENTRY_STDIN_CONFIG: '1' }, stdio: ['pipe', 'pipe', 'inherit'] })
  try {
    child.stdin.write(`${JSON.stringify({ token: TOKEN, attach: [] })}\n`)
    const port = Number(await new Promise((resolve) => child.stdout.once('data', (d) => resolve(String(d).trim()))))
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 403)
    const res = await fetch(`http://127.0.0.1:${port}/`, { headers: { [HEADER]: TOKEN } })
    assert.deepEqual(await res.json(), { env: false })
  } finally { child.kill('SIGKILL') }
})

test('the guard exits when stdin closes without settings', async () => {
  const child = spawn(process.execPath, ['--import', guard, '-e', 'setInterval(()=>{},1000)'], { env: { AGENTRY_STDIN_CONFIG: '1' }, stdio: ['pipe', 'ignore', 'ignore'] })
  child.stdin.end()
  const code = await new Promise((resolve) => child.on('exit', resolve))
  assert.equal(code, 1)
})

test('another computer gets in under the shared name only, and only to the API paths', async () => {
  const undo = installGate(http, TOKEN, { shared: ['Box.ts.net'] })
  const server = http.createServer((req, res) => res.end('ok'))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const ask = (path, host) => new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: server.address().port, path, headers: { host } }, (res) => { res.resume(); resolve(res.statusCode) }).on('error', reject))
  try {
    assert.equal(await ask('/v1/agents/devices/redeem', 'box.ts.net'), 200)
    assert.equal(await ask('/v1/agents/server', 'box.ts.net:443'), 200)
    assert.equal(await ask('/health', 'box.ts.net'), 200)
    for (const path of ['/', '/api/settings', '/v1/../api', '/v1/%2e%2e/api', '/v1']) assert.equal(await ask(path, 'box.ts.net'), 403, path)
    assert.equal(await ask('/v1/agents/server', '127.0.0.1'), 403)
    assert.equal(await ask('/v1/agents/server', 'other.ts.net'), 403)
  } finally { undo(); server.close() }
  // With nothing shared the gate is as strict as before.
  assert.equal(sharedRequest({ headers: { host: 'box.ts.net' }, url: '/v1/agents/server' }, []), false)
})

test('two windows of two places are answered at the same time, each for its own place', async () => {
  const undo = installGate(http, 'T'.repeat(20))
  const store = globalThis[Symbol.for('agentry.place')]
  const server = http.createServer(async (req, res) => {
    const before = store.getStore()
    await new Promise((r) => setTimeout(r, 30))
    res.end(JSON.stringify([before ?? null, store.getStore() ?? null, req.headers['x-agentry-place'] ?? null]))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const ask = (place) => fetch(`http://127.0.0.1:${server.address().port}/`, { headers: { 'x-agentry-launch': 'T'.repeat(20), ...(place ? { 'x-agentry-place': place } : {}) } }).then((r) => r.json())
  try {
    const [a, b] = ['https://a.example.com', 'http://127.0.0.1:9']
    assert.deepEqual(await Promise.all([ask(a), ask(b), ask(), ask('file:///etc')]), [[a, a, null], [b, b, null], [null, null, null], [null, null, null]])
  } finally { undo(); server.closeAllConnections(); server.close() }
})
