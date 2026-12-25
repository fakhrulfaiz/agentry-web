import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServerSandbox } from '../server-sandbox.mjs'

const server = { id: 'c1', name: 'Office', kind: 'server', url: 'http://office.ts.net:3085' }
const setup = (answers) => {
  const seen = []
  const one = createServerSandbox({
    name: 'laptop',
    connections: { list: () => [{ id: 'local', name: 'This computer', kind: 'local' }, server], get: (id) => (id === 'c1' ? server : undefined) },
    callServer: async (id, method, path, body) => { seen.push(['server', method, path, body]); return answers.server(method) },
    call: async (method, path, body) => { seen.push(['here', method, path, body]); return answers.here },
  })
  return { one, seen }
}
const made = { status: 201, body: { id: 'k1', key: 'ask_secret', address: 'http://127.0.0.1:3090', service_id: 'env' } }

test('the service of a server is added here under the server\'s own name, never as loopback', async () => {
  const { one, seen } = setup({ server: () => made, here: { status: 200, body: {} } })
  assert.deepEqual(one.servers(), [{ id: 'c1', name: 'Office' }])
  assert.deepEqual(await one.use('c1'), { ok: true })
  assert.deepEqual(seen.at(-1), ['here', 'POST', '/agents/sandbox-services', { name: 'Office sandboxes', address: 'http://office.ts.net:3090', key: 'ask_secret' }])
})

test('a key that cannot be used here is taken back, and no answer holds it', async () => {
  const { one, seen } = setup({ server: (method) => (method === 'POST' ? made : { status: 200, body: {} }), here: { status: 400, body: { error: { message: 'It does not answer' } } } })
  const answer = await one.use('c1')
  assert.match(answer.error, /does not answer/)
  assert.ok(!JSON.stringify(answer).includes('ask_secret'))
  assert.deepEqual(seen.at(-1).slice(0, 3), ['server', 'DELETE', '/agents/sandbox-services/keys/k1?service_id=env'])
})
