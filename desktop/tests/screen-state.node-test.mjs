import test from 'node:test'
import assert from 'node:assert/strict'
import { createScreenState } from '../screen-state.mjs'

const answer = (body) => async () => new Response(JSON.stringify(body), { status: 200 })

test('reads the API state and tells when it changed', async () => {
  let changes = 0
  const screen = createScreenState({ apiUrl: () => 'http://x', headers: () => ({}), onChange: () => { changes++ }, fetch: answer({ available: true, busy: true, stopped: false }) })
  await screen.refresh()
  assert.deepEqual(screen.get(), { available: true, busy: true, stopped: false })
  await screen.refresh()
  assert.equal(changes, 1)
})

test('Stop posts to the API and keeps what it answers', async () => {
  const seen = []
  const screen = createScreenState({ apiUrl: () => 'http://x', headers: () => ({ authorization: 'Bearer k' }), fetch: async (url, init) => { seen.push([url, init.method, init.body]); return new Response(JSON.stringify({ available: true, busy: false, stopped: true })) } })
  assert.equal((await screen.stop(true)).stopped, true)
  assert.deepEqual(seen, [['http://x/v1/agents/screen', 'POST', '{"stopped":true}']])
})

test('an API that does not answer leaves the state as it was', async () => {
  const screen = createScreenState({ apiUrl: () => 'http://x', headers: () => ({}), fetch: async () => { throw new Error('down') } })
  await screen.refresh()
  assert.equal(screen.get().available, false)
})
