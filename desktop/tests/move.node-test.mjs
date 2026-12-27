import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { createMove } from '../move.mjs'

const listen = (handler) => new Promise((ready) => { const s = createServer((req, res) => void handler(req, res)); s.listen(0, '127.0.0.1', () => ready({ url: `http://127.0.0.1:${s.address().port}`, end: () => { s.closeAllConnections(); s.close() } })) })
const bytesOf = async (req) => { const all = []; for await (const c of req) all.push(c); return Buffer.concat(all) }

/** Both APIs, as far as a move talks to them. `bad(call)` may answer instead. */
async function setup({ bad = () => undefined, settings = { move: null } } = {}) {
  const calls = []
  const text = Array.from({ length: 50 }, (_, n) => `{"k":"data","n":${n}}\n`).join('')
  const got = new Map()
  const pc = await listen(async (req, res) => {
    const call = `pc ${req.method} ${req.url.replace('/v1/agents/moves', '').replace(/mv_\w+/, 'ID')}`
    calls.push(call); await bytesOf(req)
    if (bad(call, res)) return
    if (req.url.endsWith('/records')) return res.end(text)
    res.end(JSON.stringify(req.method === 'GET' ? { goes: { bytes: 300 } } : { format: 1, root: '/x', sessions: [] }))
  })
  const srv = await listen(async (req, res) => {
    const call = `srv ${req.method} ${req.url.replace('/v1/agents/moves', '').replace(/mv_\w+/, 'ID')}`
    calls.push(call); const body = await bytesOf(req)
    if (bad(call, res)) return
    const part = /parts\/(\d+)/.exec(req.url)?.[1]
    if (part) got.set(Number(part), body)
    res.end(JSON.stringify({ summary: { bots: [] } }))
  })
  const c = { id: 's', kind: 'server', name: 'Office', url: srv.url }
  const move = createMove({
    settings: () => settings, save: (change) => { settings = { ...settings, ...change } }, home: { wake: async () => {} }, words: () => 'no answer', partBytes: 100, firstMs: 1,
    connections: { get: (id) => (id === 's' ? c : undefined), key: () => 'k', reach: async () => ({ ok: true }) }, local: () => ({ apiUrl: pc.url, headers: {} }),
  })
  return { move, calls, text, got, phase: () => settings.move?.phase ?? null, end: () => { pc.end(); srv.end() } }
}
const status = (res, code) => { res.statusCode = code; res.end('{"error":{"message":"no"}}'); return true }

test('copies in parts, sends one again after a lost answer, and switches this computer off before the server begins', async () => {
  let lost = 0
  const t = await setup({ bad: (call, res) => call.includes('parts/2') && lost++ === 0 && Boolean(res.destroy()) })
  assert.deepEqual(await t.move.copy('s'), { ok: true })
  assert.equal(Buffer.concat([...t.got.values()]).toString(), t.text)
  assert.equal(t.calls.filter((c) => c.includes('parts/2')).length, 2)
  assert.equal(t.phase(), 'ready')
  assert.deepEqual(await t.move.start(), { ok: true, server: 's' })
  assert.ok(t.calls.indexOf('pc POST /out/ID/done') < t.calls.indexOf('srv POST /ID/start'))
  assert.equal(t.phase(), 'moved')
  t.end()
})

test('a copy that fails goes on the server and this computer goes on; a server that cannot be told is told at the next start', async () => {
  const t = await setup({ bad: (call, res) => call.includes('parts/3') && status(res, 400) })
  assert.deepEqual(await t.move.copy('s'), { error: 'no' })
  assert.deepEqual(t.calls.slice(-2), ['srv DELETE /ID', 'pc DELETE /out'])
  assert.equal(t.phase(), null)
  t.end()
  const u = await setup({ settings: { move: { id: 'mv_1', server: 's', phase: 'ready', at: 1 } }, bad: (call, res) => call.startsWith('srv') && u?.down && status(res, 503) })
  u.down = true
  await u.move.tidy()
  assert.equal(u.phase(), 'leftover')
  u.down = false
  await u.move.tidy()
  assert.equal(u.phase(), null)
  u.end()
})

test('Undo starts nothing here until the server said that its copy rests', async () => {
  let down = true
  const t = await setup({ settings: { move: { id: 'mv_1', server: 's', phase: 'moved', at: 1 } }, bad: (call, res) => call.startsWith('srv') && down && Boolean(res.destroy()) })
  assert.match((await t.move.undo()).error, /Office does not answer\. Undo needs it/)
  assert.ok(!t.calls.includes('pc DELETE /out'))
  assert.equal(t.phase(), 'moved')
  down = false
  assert.deepEqual(await t.move.undo(), { ok: true })
  assert.deepEqual(t.calls.slice(-2), ['srv POST /ID/stop', 'pc DELETE /out'])
  assert.equal(t.phase(), null)
  t.end()
})
