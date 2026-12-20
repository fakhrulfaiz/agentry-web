import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listBrains, saveBrain } from '../brain.mjs'

const answer = (body, ok = true) => async () => ({ ok, json: async () => body })

test('lists the agents of this computer without the Agentry entry, with why one is not ready', async () => {
  const list = await listBrains({ apiUrl: 'http://x', headers: {}, doFetch: answer({ data: [
    { id: 'api', name: 'Agentry', kind: 'api', available: true },
    { id: 'coding:opencode', name: 'OpenCode', kind: 'coding', available: true },
    { id: 'coding:gemini', name: 'Gemini CLI', kind: 'coding', available: false, reason: 'Gemini CLI is not installed on this computer', install: { command: 'npm i -g @google/gemini-cli' } },
  ] }) })
  assert.deepEqual(list.map((a) => [a.id, a.available]), [['opencode', true], ['gemini', false]])
  assert.equal(list[1].install, 'npm i -g @google/gemini-cli')
})

test('an API that does not answer leaves only Agentry', async () => {
  assert.deepEqual(await listBrains({ apiUrl: 'http://x', headers: {}, doFetch: async () => { throw new Error('down') } }), [])
  assert.deepEqual(await listBrains({ apiUrl: 'http://x', headers: {}, doFetch: answer({}, false) }), [])
})

test('saves an agent or null as the default brain and refuses nonsense', async () => {
  const sent = []
  const doFetch = async (url, init) => { sent.push([url, init.body]); return { ok: true } }
  assert.deepEqual(await saveBrain({ apiUrl: 'http://x', headers: {}, doFetch }, { tool: 'opencode' }), { ok: true })
  assert.deepEqual(await saveBrain({ apiUrl: 'http://x', headers: {}, doFetch }, null), { ok: true })
  assert.deepEqual(sent.map(([, body]) => body), ['{"default_brain":{"tool":"opencode"}}', '{"default_brain":null}'])
  assert.deepEqual(await saveBrain({ apiUrl: 'http://x', headers: {}, doFetch }, { tool: '' }), { error: 'bad' })
})
