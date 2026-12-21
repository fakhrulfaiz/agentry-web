// This computer's screen: the gate waits while the person uses the computer and stops on the tray switch; the endpoint
// takes only its own token and speaks to one driver process under its own ids.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { AWAY_SECONDS, createScreenGate, startScreenServer, takesForeground } from '../screen-host.mjs'

test('only a call without the app, or asked for the front, takes the foreground', () => {
  assert.equal(takesForeground('get_window_state', {}), false)
  assert.equal(takesForeground('launch_app', {}), false)
  assert.equal(takesForeground('click', { pid: 42, element_index: 3 }), false)
  assert.equal(takesForeground('click', { x: 1, y: 2 }), true)
  assert.equal(takesForeground('type_text', { pid: 42, delivery_mode: 'foreground' }), true)
  assert.equal(takesForeground('drag', { pid: 42 }), true)
})

test('a foreground action waits while the person is at the computer, and the Stop switch refuses every action', () => {
  let idle = 2
  let clock = 100_000
  const gate = createScreenGate({ idleSeconds: () => idle, now: () => clock })
  assert.match(gate.refusal('click', { x: 1 }), /person is using this computer/u)
  assert.equal(gate.refusal('click', { pid: 7 }), null)
  assert.equal(gate.refusal('get_window_state', {}), null)
  idle = AWAY_SECONDS
  assert.equal(gate.refusal('click', { x: 1 }), null)
  gate.acted('click', { x: 1 })
  // Its own click reads as a touch a moment later: not the person's.
  clock += 1_000
  idle = 0
  assert.equal(gate.refusal('click', { x: 1 }), null)
  gate.stop(true)
  assert.match(gate.refusal('click', { pid: 7 }), /stopped bots/u)
  assert.equal(gate.refusal('screenshot', {}), null)
})

function fakeDriver(seen) {
  return () => {
    const child = new EventEmitter()
    child.stdin = new PassThrough()
    child.stdout = new PassThrough()
    child.stderr = new PassThrough()
    child.kill = () => {}
    let buffer = ''
    child.stdin.on('data', (chunk) => {
      buffer += chunk
      for (let at = buffer.indexOf('\n'); at !== -1; at = buffer.indexOf('\n')) {
        const message = JSON.parse(buffer.slice(0, at))
        buffer = buffer.slice(at + 1)
        seen.push(message.method)
        if (message.id === undefined) continue
        const result = message.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'cua-driver', version: '0' } }
          : message.method === 'tools/list' ? { tools: [{ name: 'click' }] }
          : { content: [{ type: 'text', text: `did ${message.params.name}` }] }
        child.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n`)
      }
    })
    return child
  }
}

test('the endpoint answers its own token only and runs calls through one driver', async () => {
  const seen = []
  const acted = []
  const server = await startScreenServer({ binary: 'cua-driver', env: {}, idleSeconds: () => AWAY_SECONDS, onActivity: (name) => acted.push(name), spawnIt: fakeDriver(seen) })
  try {
    const post = (auth, body) => fetch(server.url, { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    assert.equal((await post('Bearer nope', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 401)
    const auth = `Bearer ${server.token}`
    const hello = await (await post(auth, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })).json()
    assert.equal(hello.result.serverInfo.name, 'cua-driver')
    assert.equal((await post(auth, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202)
    const listed = await (await post(auth, { jsonrpc: '2.0', id: 'a', method: 'tools/list' })).json()
    assert.deepEqual(listed, { jsonrpc: '2.0', id: 'a', result: { tools: [{ name: 'click' }] } })
    const clicked = await (await post(auth, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'click', arguments: { pid: 1 } } })).json()
    assert.equal(clicked.result.content[0].text, 'did click')
    assert.deepEqual(acted, ['click'])
    server.gate.stop(true)
    const refused = await (await post(auth, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'click', arguments: { pid: 1 } } })).json()
    assert.equal(refused.result.isError, true)
    // One handshake with the driver, whatever the clients sent.
    assert.deepEqual(seen.filter((m) => m === 'initialize'), ['initialize'])
  } finally {
    await server.close()
  }
})

test('the app browser lets the person navigate only to web addresses and the page history', async () => {
  const { inputFits } = await import('../browser-host.mjs')
  assert.equal(inputFits('Page.navigate', { url: 'https://example.com' }), true)
  assert.equal(inputFits('Page.navigate', { url: 'file:///etc/passwd' }), false)
  assert.equal(inputFits('Runtime.evaluate', { expression: 'history.back()' }), true)
  assert.equal(inputFits('Runtime.evaluate', { expression: 'document.cookie' }), false)
})
