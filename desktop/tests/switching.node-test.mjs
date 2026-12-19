import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BACKOFF_MAX_MS, CANT_REACH_AFTER_MS, backoffMs, classify, createMonitor } from '../server-status.mjs'
import { createSwitcher, startupConnection } from '../switcher.mjs'

const LOCAL = { id: 'local', kind: 'local' }
const A = { id: 'a', kind: 'server' }
const B = { id: 'b', kind: 'server' }
const gate = () => { let go; const p = new Promise((r) => { go = r }); return { p, go } }

test('only a rejected key blocks; network trouble is transient; an old server is a notice, not a failure', () => {
  assert.deepEqual(classify({ ok: true }), { state: 'ok' })
  assert.deepEqual(classify({ ok: false, error: 'key-rejected' }), { state: 'blocked', reason: 'key-rejected' })
  assert.deepEqual(classify({ ok: false, error: 'key-not-allowed' }), { state: 'blocked', reason: 'key-not-allowed' })
  assert.deepEqual(classify({ ok: false, error: 'different-server' }), { state: 'blocked', reason: 'different-server' })
  for (const error of ['dns', 'certificate', 'refused', 'timeout', 'server-error', 'not-agentry']) assert.equal(classify({ ok: false, error }).state, 'transient', error)
  assert.deepEqual(classify({ ok: false, error: 'needs-update' }), { state: 'ok', notice: 'needs-update' })
})

test('backoff doubles from 2 s with jitter and stops at 5 minutes', () => {
  const mid = () => 0.5
  assert.deepEqual([1, 2, 3, 4].map((n) => backoffMs(n, mid)), [2000, 4000, 8000, 16000])
  assert.equal(backoffMs(1, () => 0), 1600)
  assert.ok(backoffMs(1, () => 0.999) >= 2398 && backoffMs(1, () => 0.999) <= 2400)
  assert.equal(backoffMs(30, () => 0.999), BACKOFF_MAX_MS)
})

function monitorWith(results) {
  let time = 0
  const timers = []
  const changes = []
  const monitor = createMonitor({
    ids: () => ['a'], check: async () => results.shift(), onChange: (id, s) => changes.push(s.state + (s.cantReach ? '!' : '')),
    now: () => time, random: () => 0.5, setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length }, clearTimer: () => {},
  })
  return { monitor, timers, changes, advance: (ms) => { time += ms } }
}
const tick = () => new Promise((r) => setImmediate(r))

test('a failing server is retried with backoff and says Can\'t reach only after 2 minutes; it recovers by itself', async () => {
  const t = monitorWith([{ ok: false, error: 'timeout' }, { ok: false, error: 'timeout' }, { ok: false, error: 'dns' }, { ok: true }])
  t.monitor.start(); await tick()
  assert.equal(t.monitor.status('a').state, 'transient')
  assert.equal(t.monitor.status('a').cantReach, false)
  assert.equal(t.timers.at(-1).ms, 2000)
  t.advance(30_000); t.timers.at(-1).fn(); await tick()
  assert.equal(t.timers.at(-1).ms, 4000)
  t.advance(CANT_REACH_AFTER_MS); t.timers.at(-1).fn(); await tick()
  assert.equal(t.monitor.status('a').cantReach, true)
  t.timers.at(-1).fn(); await tick()
  assert.deepEqual([t.monitor.status('a').state, t.timers.at(-1).ms], ['ok', 60_000])
  assert.deepEqual(t.changes, ['transient', 'transient!', 'ok'])
})

test('a rejected key blocks without retrying; a kick (refocus, new key) looks again at once', async () => {
  const t = monitorWith([{ ok: false, error: 'key-rejected' }, { ok: true }])
  t.monitor.start(); await tick()
  assert.deepEqual([t.monitor.status('a').state, t.monitor.status('a').reason, t.timers.length], ['blocked', 'key-rejected', 0])
  t.monitor.kick('a'); await tick()
  assert.equal(t.monitor.status('a').state, 'ok')
})

test('latest click wins: a slow pre-check is replaced and only the last target is activated', async () => {
  const slow = gate()
  const activated = []
  const events = []
  const sw = createSwitcher({
    get: (id) => ({ a: A, b: B, local: LOCAL })[id],
    reachable: async (c) => { if (c.id === 'a') await slow.p; return true },
    activate: async (c) => { activated.push(c.id) },
    onEvent: (e) => events.push(`${e.type}:${e.id}`),
  })
  const first = sw.select('a')
  const second = sw.select('b')
  assert.equal((await second).result, 'switched')
  slow.go()
  assert.equal((await first).result, 'superseded')
  assert.deepEqual(activated, ['b'])
  assert.equal(sw.target(), null)
  assert.ok(events.includes('connecting:a') && events.includes('switched:b') && !events.includes('switched:a'))
})

test('a server that does not answer the pre-check is never switched to; Local is never pre-checked', async () => {
  const activated = []
  const checked = []
  const sw = createSwitcher({
    get: (id) => ({ a: A, local: LOCAL })[id],
    reachable: async (c) => { checked.push(c.id); return false },
    activate: async (c) => { activated.push(c.id) },
    onEvent: () => {},
  })
  assert.equal((await sw.select('a')).result, 'unreachable')
  assert.equal((await sw.select('local')).result, 'switched')
  assert.deepEqual(activated, ['local'])
  assert.deepEqual(checked, ['a'])
})

test('activations never overlap, and a failed activation is reported', async () => {
  let running = 0
  let most = 0
  const sw = createSwitcher({
    get: (id) => ({ a: A, b: B })[id],
    reachable: async () => true,
    activate: async (c) => { running += 1; most = Math.max(most, running); await tick(); running -= 1; if (c.id === 'b') throw new Error('x') },
    onEvent: () => {},
  })
  const [r1, r2] = await Promise.all([sw.select('a'), sw.select('b')])
  assert.equal(most, 1)
  assert.equal(r1.result, 'superseded')
  assert.equal(r2.result, 'failed')
})

test('start-up: the remembered server when it answers, silently Local when not', async () => {
  assert.deepEqual(await startupConnection({ active: A, local: LOCAL, reachable: async () => true }), { connection: A })
  assert.deepEqual(await startupConnection({ active: A, local: LOCAL, reachable: async () => false }), { connection: LOCAL, fellBack: A })
  assert.deepEqual(await startupConnection({ active: A, local: LOCAL, reachable: async () => { throw new Error('x') } }), { connection: LOCAL, fellBack: A })
  assert.deepEqual(await startupConnection({ active: LOCAL, local: LOCAL, reachable: async () => false }), { connection: LOCAL })
})
