import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { createShareDirect, PROGRAMS } from '../share-direct.mjs'

const listen = (handler) => new Promise((ready) => { const s = createServer((req, res) => void handler(req, res)); s.listen(0, '127.0.0.1', () => ready({ url: `http://127.0.0.1:${s.address().port}`, end: () => { s.closeAllConnections(); s.close() } })) })
const bodyOf = async (req) => { let text = ''; for await (const c of req) text += c; return text }
const until = async (ok) => { for (let i = 0; i < 300; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 10)) } assert.fail('timed out') }

async function setup(settings = { direct: null }) {
  const asked = []
  const ollama = await listen(async (req, res) => {
    const body = await bodyOf(req)
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'llama3:8b' }, { name: 'embed' }] }))
    if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [{ name: 'llama3:8b', context_length: 4096 }] }))
    if (req.url === '/api/show') return res.end(JSON.stringify({ capabilities: JSON.parse(body).model === 'embed' ? ['embedding'] : ['completion', 'tools'] }))
    asked.push([req.url, JSON.parse(body).model])
    res.write('data: Hel\n\n'); setTimeout(() => res.end('data: lo\n\n'), 10)
  })
  const offers = []
  const answers = []
  let line
  const server = await listen(async (req, res) => {
    const id = /direct\/(.+)$/.exec(req.url)?.[1]
    const body = await bodyOf(req)
    if (id) { answers.push([id, body.trim()]); return res.end('{}') }
    offers.push([req.method, req.headers.authorization, JSON.parse(body)])
    if (req.method === 'PUT') return res.end('{}')
    line = res
    res.write('event: ready\ndata: {}\n\n')
  })
  let home = 'srv'
  const share = createShareDirect({
    settings: () => settings, save: (c) => { settings = { ...settings, ...c } }, home: { id: () => home, isServer: () => home !== 'local' }, headers: () => ({ 'x-agentry-device': 'device-1' }),
    connections: { get: () => ({ id: home, name: 'Office', url: server.url }), key: () => 'k', reach: async () => ({ ok: true }) }, words: () => '', onChange() {}, lookMs: 20,
    programs: { ollama: { ...PROGRAMS.ollama, base: ollama.url } },
  })
  const ask = (id, what) => line.write(`event: ask\ndata: ${JSON.stringify({ id, ...what })}\n\n`)
  return { share, offers, answers, asked, ask, setHome: (id) => { home = id }, settings: () => settings, end: () => { share.close(); ollama.end(); server.end() } }
}

test('nothing is offered or connected until a switch is on; then only its chat models', async () => {
  const t = await setup()
  await t.share.follow()
  assert.deepEqual((await t.share.state()).programs, [{ id: 'ollama', name: 'Ollama', on: false, running: true, models: 1, warning: 'llama3:8b holds only 4,096 tokens. Raise the context length in Ollama.' }])
  assert.equal(t.offers.length, 0)
  await t.share.setProgram({ id: 'ollama', on: true })
  await until(async () => (await t.share.state()).connected)
  assert.deepEqual(t.offers[0], ['POST', 'Bearer k', { models: [{ program: 'ollama', id: 'llama3:8b', context: 4096 }], folders: [] }])
  t.ask('a1', { do: 'model', program: 'ollama', body: { model: 'llama3:8b', stream: true } })
  await until(() => t.answers.length === 1)
  assert.deepEqual(t.answers[0], ['a1', '{"status":200}\ndata: Hel\n\ndata: lo'])
  assert.deepEqual(t.asked, [['/v1/chat/completions', 'llama3:8b']])
  t.end()
})

test('what is not shared is refused here, whatever the server asks', async () => {
  const t = await setup()
  await t.share.setProgram({ id: 'ollama', on: true })
  await until(async () => (await t.share.state()).connected)
  t.ask('b1', { do: 'model', program: 'ollama', body: { model: 'embed' } })
  t.ask('b2', { do: 'model', program: 'lmstudio', body: { model: 'x' } })
  t.ask('b3', { do: 'folder', folder: 'f', action: 'read', args: {} })
  await until(() => t.answers.length === 3)
  assert.deepEqual(t.answers.map(([id, text]) => [id, JSON.parse(text.split('\n')[0]).status]).sort(), [['b1', 404], ['b2', 403], ['b3', 400]])
  assert.equal(t.asked.length, 0)
  t.end()
})

test('Stop, and another home, end it', async () => {
  const t = await setup()
  await t.share.setProgram({ id: 'ollama', on: true })
  await until(async () => (await t.share.state()).connected)
  t.setHome('two')
  await t.share.follow()
  assert.deepEqual([(await t.share.state()).connected, t.share.tray().shared], [false, 0])
  t.setHome('srv')
  await t.share.follow()
  await until(async () => (await t.share.state()).connected)
  await t.share.stop()
  assert.deepEqual([(await t.share.state()).connected, t.settings().direct.programs], [false, []])
  t.end()
})
