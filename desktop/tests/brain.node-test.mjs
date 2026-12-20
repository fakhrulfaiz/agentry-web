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

import { listProviders, discoverModels, saveProvider } from '../models.mjs'

test('lists providers, finds the models a key unlocks and saves the picked ones', async () => {
  const sent = []
  const doFetch = async (url, init) => { sent.push([url.split('/model-providers')[1], init?.body]); return { ok: true, json: async () => (url.endsWith('discover') ? { data: [{ id: 'gpt-x' }] } : { available: [{ id: 'openai', name: 'OpenAI' }] }) } }
  const deps = { apiUrl: 'http://x', headers: {}, doFetch }
  assert.deepEqual(await listProviders(deps), [{ id: 'openai', name: 'OpenAI' }])
  assert.deepEqual(await discoverModels(deps, 'openai', ' k '), { models: ['gpt-x'] })
  assert.deepEqual(await saveProvider(deps, 'openai', 'k', ['gpt-x']), { ok: true })
  assert.deepEqual(sent.slice(1), [['/openai/discover', '{"api_key":"k"}'], ['/openai', '{"api_key":"k","models":["gpt-x"]}']])
  assert.deepEqual(await saveProvider(deps, 'openai', 'k', []), { error: 'empty' })
})

import { redeemCode } from '../pairing.mjs'

test('a code is spent at the host for a key, and each failure says what to do', async () => {
  const sent = []
  const ok = async (url, init) => { sent.push([url, JSON.parse(init.body)]); return { ok: true, status: 200, json: async () => ({ key: 'agk_x' }) } }
  assert.deepEqual(await redeemCode({ url: 'box.tail1.ts.net', code: ' ABC ', name: 'Mac', doFetch: ok }), { key: 'agk_x' })
  assert.deepEqual(sent, [['https://box.tail1.ts.net/v1/agents/devices/redeem', { code: 'ABC', name: 'Mac' }]])
  const wrong = async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 'invalid_code' } }) })
  assert.equal((await redeemCode({ url: 'https://h.ts.net', code: 'X', doFetch: wrong })).message, 'That code is wrong or has expired.')
  assert.equal((await redeemCode({ url: 'https://h.ts.net', code: '', doFetch: ok })).error, 'code-empty')
  assert.equal((await redeemCode({ url: 'https://h.ts.net', code: 'X', doFetch: async () => { throw new Error('down') } })).error, 'unreachable')
})
