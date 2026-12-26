import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSharing } from '../sharing.mjs'

const make = (found, { served = { ok: true }, share = false } = {}) => {
  const calls = { updates: [], served: [], saved: [] }
  const settings = { share }
  const sharing = createSharing({
    get: () => settings, save: (n) => { Object.assign(settings, n); calls.saved.push(n) },
    handle: () => ({ apiUrl: 'http://127.0.0.1:4321', update: async (c) => { calls.updates.push(c) } }),
    probe: async () => found, serve: async (a) => { calls.served.push([a.on, a.port]); return served },
  })
  return { sharing, calls, settings }
}
const ok = { state: 'ok', file: 'tailscale', dnsName: 'box.ts.net' }

test('turning it on trusts the name, serves the API port and remembers it', async () => {
  const { sharing, calls } = make(ok)
  assert.deepEqual(await sharing.set(true), { ok: true })
  assert.deepEqual(calls.updates, [{ trustedHosts: ['box.ts.net'] }])
  assert.deepEqual(calls.served, [[true, 4321]])
  assert.deepEqual(calls.saved, [{ share: true }])
  assert.deepEqual(await sharing.state(), { on: true, tailscale: { state: 'ok' }, address: 'https://box.ts.net' })
})

test('it refuses while Tailscale is not ready and names why, changing nothing', async () => {
  const { sharing, calls } = make({ state: 'signed-out' })
  assert.deepEqual(await sharing.set(true), { error: 'signed-out' })
  assert.deepEqual(calls, { updates: [], served: [], saved: [] })
})

test('a failed serve (HTTPS certificates off) is undone and not remembered', async () => {
  const { sharing, calls } = make(ok, { served: { error: 'https-off', message: 'x' } })
  assert.equal((await sharing.set(true)).error, 'https-off')
  assert.deepEqual(calls.updates, [{ trustedHosts: ['box.ts.net'] }, { trustedHosts: [] }])
  assert.deepEqual(calls.saved, [])
})

test('turning it off serves off, forgets the name and remembers; a start with it on trusts the name again', async () => {
  const { sharing, calls } = make(ok, { share: true })
  assert.deepEqual(await sharing.startNames(), ['box.ts.net'])
  await sharing.restore()
  assert.deepEqual(calls.served, [[true, 4321]])
  await sharing.set(false)
  assert.deepEqual(calls.served.at(-1), [false, 4321])
  assert.deepEqual(calls.saved, [{ share: false }])
  assert.deepEqual(await sharing.startNames(), [])
})
