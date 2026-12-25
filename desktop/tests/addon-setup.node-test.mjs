import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addonAction, createAddonSetup } from '../addon-setup.mjs'

const ONE = { id: 'dock', name: 'Agent dock', image: 'x/dock:2', port: 8790, health: '/healthz', token: 'DOCK_TOKEN', env: () => ({}), args: ['-v', 'data:/data'] }

/** Docker with at most one container, and an Agentry that remembers what was added. */
function world({ pull = { ok: true, out: '' }, taken = [], container } = {}) {
  const ran = [], added = []
  const run = async (_command, args, { env }) => {
    ran.push(args)
    if (args[0] === 'inspect') return container ? { ok: true, out: JSON.stringify([container]) } : { ok: false, out: 'No such container' }
    if (args[0] === 'image') return { ok: false, out: '' }
    if (args[0] === 'pull') return pull
    if (args[0] === 'rm') { container = undefined; return { ok: true, out: '' } }
    if (args[0] === 'run') {
      const [, host, port] = args[args.indexOf('-p') + 1].split(':')
      container = { Config: { Image: args.at(-1), Labels: { 'agentry.addon': 'dock' }, Env: [`DOCK_TOKEN=${env.DOCK_TOKEN}`] }, HostConfig: { PortBindings: { [`${port}/tcp`]: [{ HostPort: host }] } } }
    }
    return { ok: true, out: '' }
  }
  const call = async (method, path, body) => {
    if (method === 'GET') return { status: 200, body: { data: added } }
    if (path === '/agents/addons') added.push({ id: 'a1', ...body })
    return { status: 200, body: {} }
  }
  const setup = createAddonSetup({ docker: () => 'docker', env: () => ({}), call, addons: [ONE], log: () => {}, run, fetch: async () => ({ ok: true }), isFree: async (port) => !taken.includes(port), wait: async () => {} })
  return { setup, ran, added }
}

test('it takes a free port, connects with its token, and never puts the token on a command line', async () => {
  const { setup, ran, added } = world({ taken: [8790] })
  assert.deepEqual(await addonAction(setup, 'install', 'dock'), { ok: true })
  await setup.settled('dock')
  assert.deepEqual((await setup.state()).addons, [{ id: 'dock', name: 'Agent dock', address: 'http://127.0.0.1:8791', progress: { step: 'done' } }])
  assert.equal(added[0].address, 'http://127.0.0.1:8791')
  assert.match(added[0].key, /^[0-9a-f]{64}$/)
  assert.deepEqual(await setup.token('dock'), { token: added[0].key })
  assert.equal(JSON.stringify(ran).includes(added[0].key), false)
  assert.ok(ran.find((args) => args[0] === 'run').includes('127.0.0.1:8791:8790'))
})

test('an update keeps the port and the token; a failed download leaves the old one running', async () => {
  const container = { Config: { Image: 'x/dock:1', Labels: { 'agentry.addon': 'dock' }, Env: ['DOCK_TOKEN=old'] }, HostConfig: { PortBindings: { '8790/tcp': [{ HostPort: '8795' }] } } }
  const broken = world({ container, pull: { ok: false, out: 'manifest unknown' } })
  assert.equal((await broken.setup.state()).addons[0].update, true)
  broken.setup.install('dock')
  await broken.setup.settled('dock')
  assert.deepEqual((await broken.setup.state()).addons[0].progress, { step: 'download', error: 'Agent dock of this version cannot be downloaded yet.' })
  assert.equal(broken.ran.some((args) => args[0] === 'rm'), false)
  const { setup } = world({ container })
  setup.install('dock')
  await setup.settled('dock')
  const [now] = (await setup.state()).addons
  assert.deepEqual([now.address, now.update, (await setup.token('dock')).token], ['http://127.0.0.1:8795', undefined, 'old'])
})

test('it touches no container that it did not make, and knows only its own add-ons', async () => {
  const { setup, ran } = world({ container: { Config: { Image: 'other', Labels: {}, Env: [] }, HostConfig: { PortBindings: {} } } })
  assert.deepEqual(await setup.remove('dock'), { ok: true })
  assert.equal(ran.some((args) => args[0] === 'rm'), false)
  assert.deepEqual(setup.install('something'), { error: 'unknown' })
  assert.deepEqual(await addonAction(setup, 'exec', 'dock'), { error: 'unknown' })
})
