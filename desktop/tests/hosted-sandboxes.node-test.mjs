import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHostedSandboxes } from '../hosted-sandboxes.mjs'
import { setupAction } from '../sandbox-setup.mjs'

const json = (body, status = 200) => new Response(JSON.stringify(body), { status })

/** The service, the API and the supervisor, in memory. */
function world({ accepts = true, busy = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'hosted-'))
  const file = join(dir, 'main.mjs')
  writeFileSync(file, '')
  const w = { dir, services: [], places: [], started: [], stopped: 0, stored: new Map(), settings: {}, ports: [4101, 4102, 4103], busy }
  w.make = () => createHostedSandboxes({
    file, runtime: 'node', guard: '/g.mjs', userData: dir, log: () => {},
    secrets: { get: (n) => w.stored.get(n), set: (n, v) => w.stored.set(n, v) }, settings: () => w.settings, save: (change) => { w.settings = { ...w.settings, ...change } },
    isFree: async (port) => !w.busy.includes(port), newPort: async () => w.ports.shift(),
    supervise: (spec) => { w.started.push(spec); setTimeout(() => spec.onState('up'), 0); return { stop: async () => { w.stopped += 1 } } },
    call: async (method, path, body) => {
      if (method === 'GET') return { status: 200, body: { data: w.services } }
      const id = path.split('/')[3]
      if (id === undefined) w.services.push({ id: 'sbs_1', ...body })
      else Object.assign(w.services.find((s) => s.id === id), body)
      return { status: 200, body: {} }
    },
    fetch: async (url, { method, body }) => {
      const path = new URL(url).pathname
      const given = body ? JSON.parse(body) : undefined
      if (path.endsWith('/test')) return json(accepts ? { ok: true } : { ok: false, reason: 'E2B refused the API key' })
      if (method === 'GET') return json({ data: w.places })
      if (method === 'POST') w.places.push({ id: `p${w.places.length}`, ...given })
      else Object.assign(w.places.find((p) => path.endsWith(p.id)), given)
      return json({})
    },
  })
  return w
}

test('a key starts the service and connects it once; another key for the same place takes its place', async () => {
  const w = world()
  const hosted = w.make()
  assert.deepEqual(await setupAction({}, 'hosted', hosted, { kind: 'e2b', key: ' e2b_a ' }), { ok: true })
  assert.deepEqual(await hosted.connect({ kind: 'daytona', key: 'dtn' }), { ok: true })
  assert.deepEqual(await hosted.connect({ kind: 'e2b', key: 'e2b_b' }), { ok: true })
  assert.equal(w.started.length, 1)
  assert.deepEqual(w.services.map((s) => s.address), ['http://127.0.0.1:4101'])
  assert.deepEqual(w.places.map((p) => [p.kind, p.secrets.api_key]), [['e2b', 'e2b_b'], ['daytona', 'dtn']])
  const { env } = w.started[0]
  assert.equal(env.AGENTRY_SANDBOX_HOSTED_ONLY, 'on')
  assert.equal(env.AGENTRY_SANDBOX_HOST, '127.0.0.1')
  // Its environment has only the fingerprints of the two keys.
  assert.ok(![w.stored.get('hosted-key'), w.stored.get('hosted-admin-key'), 'e2b_a'].some((key) => JSON.stringify(env).includes(key)))
})

test('a refused key leaves nothing running and nothing connected', async () => {
  const w = world({ accepts: false })
  assert.deepEqual(await w.make().connect({ kind: 'e2b', key: 'x' }), { error: 'E2B refused the API key.' })
  assert.deepEqual([w.services.length, w.places.length, w.stopped, w.settings.hostedPort], [0, 0, 1, undefined])
  assert.deepEqual(await w.make().connect({ kind: 'other', key: 'x' }), { error: 'Enter the key.' })
})

test('it runs again at the next start, says when it has another port, and stays off once it is removed', async () => {
  const w = world()
  assert.equal(await w.make().resume(), 'none')
  await w.make().connect({ kind: 'e2b', key: 'k' })
  w.busy.push(4101)
  assert.equal(await w.make().resume(), 'up')
  assert.equal(w.services[0].address, 'http://127.0.0.1:4102')
  assert.equal(w.settings.hostedPort, 4102)
  w.services = []
  assert.equal(await w.make().resume(), 'none')
  assert.equal(w.settings.hostedPort, null)
  assert.equal(w.started.length, 2)
})
