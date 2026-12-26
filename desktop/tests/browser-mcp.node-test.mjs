import test from 'node:test'
import assert from 'node:assert/strict'
import { allowedUrl, createToolRunner, startBrowserServer } from '../browser-mcp.mjs'

const fakePage = (log, id) => ({
  navigate: async (url) => { log.push([id, 'navigate', url]); return `at ${url}` },
  back: async () => 'back', snapshot: async () => 'snap', click: async (ref) => `clicked ${ref}`,
  type: async (ref, text, submit) => `typed ${text} ${submit}`, key: async (key) => key, screenshot: async () => 'AAAA', wait: async () => 'waited',
})

async function withServer(fn) {
  const log = []
  const server = await startBrowserServer({ page: (id, profile) => fakePage(log, `${profile}:${id}`) })
  try { await fn(server, log) } finally { await server.close() }
}
const post = (server, id, body, token = server.token) => fetch(`${server.url}/${id}/chat1`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })

test('only http and https addresses are allowed', () => {
  assert.equal(allowedUrl('https://example.com/a'), true)
  for (const bad of ['file:///etc/passwd', 'chrome://settings', 'data:text/html,hi', 'javascript:alert(1)', 'nope']) assert.equal(allowedUrl(bad), false)
})

test('lists the tools and runs one for the bot named in the path', async () => {
  await withServer(async (server, log) => {
    const list = await (await post(server, 'bot_a', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json()
    assert.ok(list.result.tools.some((t) => t.name === 'browser_navigate'))
    const called = await (await post(server, 'bot_a', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'browser_navigate', arguments: { url: 'https://example.com' } } })).json()
    assert.equal(called.result.content[0].text, 'at https://example.com')
    assert.deepEqual(log, [['bot_a:chat1', 'navigate', 'https://example.com']])
  })
})

test('refuses a file address, a missing token and an unsafe id', async () => {
  await withServer(async (server, log) => {
    const file = await (await post(server, 'a', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'browser_navigate', arguments: { url: 'file:///etc/passwd' } } })).json()
    assert.equal(file.result.isError, true)
    assert.deepEqual(log, [])
    assert.equal((await post(server, 'a', {}, 'wrong')).status, 401)
    assert.equal((await post(server, '..%2Fx', {})).status, 404)
  })
})

test('a screenshot comes back as an image and a notification gets no reply', async () => {
  await withServer(async (server) => {
    const shot = await (await post(server, 'a', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'browser_take_screenshot', arguments: {} } })).json()
    assert.equal(shot.result.content[0].type, 'image')
    assert.equal((await post(server, 'a', { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202)
  })
})

test('the picture route needs the token and answers 204 before a page is open', async () => {
  const server = await startBrowserServer({ page: () => ({}), view: async (id) => (id === 'open' ? { data: 'AA', url: 'https://a.test/', title: 'A', width: 10, height: 5 } : null) })
  try {
    const get = (id, token = server.token) => fetch(`${server.url.replace('/mcp', '/view')}/${id}`, { headers: { authorization: `Bearer ${token}` } })
    assert.equal((await get('open', 'wrong')).status, 401)
    assert.equal((await get('none')).status, 204)
    assert.equal((await (await get('open')).json()).url, 'https://a.test/')
  } finally { await server.close() }
})

test('input needs the token, reaches the named chat, and says when there is no page', async () => {
  const got = []
  const server = await startBrowserServer({ page: () => ({}), input: async (id, commands) => { got.push([id, commands]); return id === 'open' } })
  try {
    const send = (id, body, token = server.token) => fetch(`${server.url.replace('/mcp', '/input')}/${id}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
    const commands = [{ method: 'Input.insertText', params: { text: 'a' } }]
    assert.equal((await send('open', { commands }, 'wrong')).status, 401)
    assert.equal((await send('open', { commands })).status, 204)
    assert.equal((await send('none', { commands })).status, 409)
    assert.equal((await send('open', {})).status, 409)
    assert.deepEqual(got, [['open', commands], ['none', commands]])
  } finally { await server.close() }
})

test('a page that never answers ends the call with an error instead of holding the turn', async () => {
  const run = createToolRunner({ page: () => ({ snapshot: () => new Promise(() => {}) }) }, { limitMs: 20 })
  const result = await run('a', 'browser_snapshot')
  assert.equal(result.isError, true)
  assert.match(result.content[0].text, /did not answer in time/)
})
