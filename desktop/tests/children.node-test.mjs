import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, statSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensureLocalKey, startAgentry, keptRows } from '../children.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = mkdtempSync(join(tmpdir(), 'agentry-children-'))
const out = join(root, 'out')
const apiPackage = join(root, 'api-pkg')
const webDir = join(root, 'web')
const fakeApi = join(root, 'fake-api.mjs')

before(() => {
  mkdirSync(out, { recursive: true })
  mkdirSync(join(apiPackage, 'profiles'), { recursive: true })
  writeFileSync(join(apiPackage, 'profiles', 'local.patch.yml'), '- id: agents-api\n')
  mkdirSync(webDir, { recursive: true })
  writeFileSync(fakeApi, `
import http from 'node:http'
import { writeFileSync } from 'node:fs'
const port = Number(process.argv[process.argv.indexOf('--port') + 1])
writeFileSync(${JSON.stringify(out)} + '/api.json', JSON.stringify({ env: process.env, argv: process.argv.slice(2) }))
http.createServer((req, res) => { res.end('ok') }).listen(port, '127.0.0.1')
`)
  writeFileSync(join(webDir, 'server.mjs'), `
import http from 'node:http'
import { writeFileSync } from 'node:fs'
const port = Number(process.argv[process.argv.indexOf('-p') + 1])
let apiAnswered = false
try { apiAnswered = (await fetch(process.env.AGENTRY_API_URL + '/health')).ok } catch {}
writeFileSync(${JSON.stringify(out)} + '/web.json', JSON.stringify({ env: process.env, argv: process.argv.slice(2), apiAnswered }))
http.createServer((req, res) => { res.end('ok') }).listen(port, '127.0.0.1')
`)
})
after(() => rmSync(root, { recursive: true, force: true }))

const paths = () => ({
  source: 'checkouts', guard: join(here, '..', 'guard.mjs'),
  dsh: { args: [fakeApi] }, apiPackage, webDir, webArgs: [], webStandalone: true,
})
const read = (name) => JSON.parse(readFileSync(join(out, name), 'utf8'))

async function run(userData, extra = {}) {
  process.env.DEEPSEEK_API_KEY = 'shell-model-key'
  process.env.DATABASE_URL = 'postgres://shell'
  process.env.AGENTRY_API_URL = 'http://shell.invalid'
  const states = []
  const handle = await startAgentry({ resources: root, userData, onState: (s) => states.push(s), ...extra }, { paths: paths() })
  await handle.ready
  return { handle, states }
}

test('both children start together and ready waits for the API and the web server', async () => {
  const { handle } = await run(join(root, 'u1'))
  try {
    assert.deepEqual(handle.state(), { api: 'up', web: 'up', apiPort: Number(new URL(handle.apiUrl).port), webPort: Number(new URL(handle.webUrl).port) })
  } finally { await handle.stop() }
})

test('asleep, only the web server runs; waking starts the API and sleeping ends it', async () => {
  const { handle } = await run(join(root, 'u-asleep'), { asleep: true })
  try {
    assert.equal(handle.state().api, 'asleep')
    assert.equal(handle.pids().api, undefined)
    await handle.update({ modelKey: 'kept-for-later' })
    assert.equal(handle.pids().api, undefined)
    await handle.wake()
    assert.equal(handle.state().api, 'up')
    assert.equal(read('api.json').env.DEEPSEEK_API_KEY, 'kept-for-later')
    const pid = handle.pids().api
    await handle.sleep()
    assert.equal(handle.state().api, 'asleep')
    assert.throws(() => process.kill(pid, 0))
  } finally { await handle.stop() }
})

test('the web child gets the API address, apikey mode, a long session secret and a free port', async () => {
  const { handle } = await run(join(root, 'u2'))
  try {
    const { env, argv } = read('web.json')
    assert.equal(env.AGENTRY_API_URL, handle.apiUrl)
    assert.equal(env.AGENTRY_WEB_AUTH, 'apikey')
    assert.ok(Buffer.from(env.AGENTRY_WEB_SESSION_SECRET, 'hex').length >= 32)
    assert.equal(`http://127.0.0.1:${argv[argv.indexOf('-p') + 1]}`, handle.webUrl)
    assert.ok(Number(new URL(handle.webUrl).port) > 0)
  } finally { await handle.stop() }
})

test('the API child gets its database file under userData and public webhooks off', async () => {
  const userData = join(root, 'u3')
  const { handle } = await run(userData)
  try {
    const { env } = read('api.json')
    assert.equal(env.AGENTRY_DATABASE_FILE, join(userData, 'data', 'agentry.db'))
    assert.equal(env.AGENTRY_PUBLIC_WEBHOOKS, '0')
    assert.equal(env.DSH_TELEMETRY_DISABLED, '1')
    assert.equal(env.AGENTRY_CODING_TOOLS, 'claude-code,codex,gemini,opencode,hermes,pi')
    assert.equal(env.ELECTRON_RUN_AS_NODE, '1')
    assert.match(env.AGENTRY_LOCAL_KEY_HASH, /^sha256:[0-9a-f]{64}$/)
    assert.equal(env.AGENTRY_FEATURES_DISABLE, undefined)
    const patchText = readFileSync(join(userData, 'dsh', 'profiles', 'agents', 'cordis.patch.yml'), 'utf8')
    assert.match(patchText, /^- id: agents-api/m)
    assert.match(patchText, /- id: web-runtime\n  config:[\s\S]*printUrl: false/) // DSH's token URL stays out of api.log
  } finally { await handle.stop() }
})

test('the profile reloads its patch live, so a setting the API saves (computer use on) applies without a restart', async () => {
  const userData = join(root, 'u-reload')
  const { handle } = await run(userData)
  try {
    const manifest = JSON.parse(readFileSync(join(userData, 'dsh', 'profiles', 'agents', 'package.json'), 'utf8'))
    assert.equal(manifest.dsh.profile.patchReload, 'live')
  } finally { await handle.stop() }
})

test('the same key is returned after a restart of the shell', async () => {
  const userData = join(root, 'u4')
  const first = await run(userData)
  const key = first.handle.key
  await first.handle.stop()
  const second = await run(userData)
  try {
    assert.equal(second.handle.key, key)
    assert.match(key, /^agk_[A-Za-z0-9_-]{43}$/)
    assert.equal(statSync(join(userData, 'data', 'local-key')).mode & 0o777, 0o600)
  } finally { await second.handle.stop() }
})

test('the sign-in key moves from the older file into the secrets store, and stays in the file when the store does not keep it', () => {
  const store = new Map()
  const secrets = { get: (name) => store.get(name), set: (name, value) => { store.set(name, value) } }
  const dir = join(root, 'key-move')
  const file = join(dir, 'local-key')
  const before = ensureLocalKey(dir)
  assert.equal(readFileSync(file, 'utf8').trim(), before.key)
  assert.deepEqual(ensureLocalKey(dir, { get: () => undefined, set: () => { throw new Error('locked') } }), before)
  assert.equal(existsSync(file), true)
  assert.deepEqual(ensureLocalKey(dir, secrets), before)
  assert.equal(existsSync(file), false)
  assert.deepEqual(ensureLocalKey(dir, secrets), before)
})

test('neither child sees the parent environment, and the model key goes only to the API', async () => {
  const { handle } = await run(join(root, 'u5'), { modelKey: 'the-model-key' })
  try {
    const api = read('api.json').env
    const web = read('web.json').env
    assert.equal(api.DEEPSEEK_API_KEY, 'the-model-key')
    assert.equal(web.DEEPSEEK_API_KEY, '')
    assert.equal(api.DATABASE_URL, undefined)
    assert.equal(web.DATABASE_URL, undefined)
    assert.equal(api.AGENTRY_DATABASE_URL, '')
    assert.notEqual(web.AGENTRY_API_URL, 'http://shell.invalid')
    for (const env of [api, web]) {
      assert.equal(JSON.stringify(env).includes('shell-model-key'), false)
      assert.equal(JSON.stringify(env).includes('shell.invalid'), false)
    }
  } finally { await handle.stop() }
})

test('a disabled feature reaches the API as AGENTRY_FEATURES_DISABLE', async () => {
  const { handle } = await run(join(root, 'u6'), { features: [] })
  try {
    assert.equal(read('api.json').env.AGENTRY_FEATURES_DISABLE, 'bots')
  } finally { await handle.stop() }
})

test('the API child gets the chosen workspace folder, and a change restarts it on the new one', async () => {
  const userData = join(root, 'u7')
  const first = join(root, 'ws-one')
  const second = join(root, 'ws-two')
  const { handle } = await run(userData, { workspaceRoot: first })
  try {
    assert.equal(read('api.json').env.AGENTRY_WORKSPACES, first)
    assert.equal(existsSync(first), true)
    rmSync(join(out, 'api.json'))
    await handle.update({ workspaceRoot: second })
    for (let i = 0; i < 100 && !existsSync(join(out, 'api.json')); i++) await new Promise((r) => setTimeout(r, 100))
    assert.equal(read('api.json').env.AGENTRY_WORKSPACES, second)
    assert.equal(read('web.json').env.AGENTRY_WORKSPACES, '')
  } finally { await handle.stop() }
})

test('switching the API address restarts only the web child, which then talks to the chosen server; no key or token is in an environment', async () => {
  const { handle } = await run(join(root, 'u8'))
  try {
    const apiPid = handle.pids().api
    const webPid = handle.pids().web
    rmSync(join(out, 'web.json'))
    await handle.switchApi('https://hosted.example.com')
    for (let i = 0; i < 100 && !existsSync(join(out, 'web.json')); i++) await new Promise((r) => setTimeout(r, 100))
    for (let i = 0; i < 100 && handle.state().web !== 'up'; i++) await new Promise((r) => setTimeout(r, 100))
    assert.equal(read('web.json').env.AGENTRY_API_URL, 'https://hosted.example.com')
    assert.equal(handle.pids().api, apiPid)
    assert.notEqual(handle.pids().web, webPid)
    assert.equal(handle.upstream(), 'https://hosted.example.com')
    for (const name of ['api.json', 'web.json']) assert.equal(JSON.stringify(read(name).env).includes(handle.launchToken), false)
    assert.match(handle.launchToken, /^[0-9a-f]{64}$/)
    // The children answer only with the token: a bare request is refused.
    assert.equal((await fetch(`${handle.webUrl}/`)).status, 403)
    assert.equal((await fetch(`${handle.webUrl}/`, { headers: { 'x-agentry-launch': handle.launchToken } })).status, 200)
    await handle.switchApi(null)
    assert.equal(handle.upstream(), handle.apiUrl)
  } finally { await handle.stop() }
})

test('a shipped node binary runs the API host only; the web child stays on the shell runtime', async () => {
  const seen = []
  const fake = (o) => { seen.push([o.name, o.command]); return { pid: () => 1, restart: async () => {}, stop: async () => {} } }
  const h = await startAgentry({ resources: root, userData: join(root, 'u-node2') }, { paths: { ...paths(), nodeBinary: '/shipped/node.exe' }, supervise: (o) => { const s = fake(o); if (o.name === 'api') queueMicrotask(() => o.onState('up')); return s } })
  await new Promise((r) => setTimeout(r, 50))
  await h.stop()
  assert.deepEqual(seen.sort(), [['api', '/shipped/node.exe'], ['web', process.execPath]])
})

test('a start keeps the rows the person added to the profile and renews only ours', () => {
  const text = "# a comment\n- id: agents-api\n  config:\n    prefix: '/old'\n    list:\n      - id: inner\n\n- id: web-runtime\n  config:\n    printUrl: false\n- id: llm-pi-ai\n  name: \"@deepseek-ai/dsh-llm-pi-ai\"\n  config:\n    providers:\n      fake:\n        models:\n          - id: agents-api\n- insert:\n    - id: mcp-server-notes\n      name: x\n"
  const kept = keptRows(text)
  assert.doesNotMatch(kept, /old|printUrl|comment/)
  assert.match(kept, /^- id: llm-pi-ai\n {2}name: "@deepseek-ai\/dsh-llm-pi-ai"\n {2}config:\n {4}providers:\n {6}fake:\n {8}models:\n {10}- id: agents-api\n- insert:\n {4}- id: mcp-server-notes\n {6}name: x$/)
  assert.equal(keptRows(kept), kept)
  assert.equal(keptRows(''), '')
})

test('the screen rows of the profile patch (the setting DSH saved on one, the adapter insert) are renewed with ours, not kept twice', () => {
  const text = '- id: ui-cua\n  config:\n    enabled: true\n- insert:\n    - id: cua-driver-adapter\n      name: x\n- insert:\n    - id: mcp-server-notes\n      name: y\n'
  assert.equal(keptRows(text), '- insert:\n    - id: mcp-server-notes\n      name: y')
})

test('an update that moved the API folder replaces the link an older version left, and touches nothing behind it', async () => {
  const { linkProfile } = await import('../children.mjs')
  const { SCREEN_ADAPTER } = await import('../paths.mjs')
  const fs = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = fs.mkdtempSync(join(tmpdir(), 'agentry-link-'))
  try {
    const patch = join(dir, 'patch.yml')
    fs.writeFileSync(patch, '- id: agents-api\n')
    const link = join(dir, 'profile', 'node_modules', '@agentry', 'api')
    fs.mkdirSync(join(dir, 'profile', 'node_modules', '@agentry'), { recursive: true })
    fs.symlinkSync(join(dir, 'gone'), link, 'junction')
    for (const name of ['one', 'two']) {
      fs.mkdirSync(join(dir, name))
      fs.writeFileSync(join(dir, name, 'keep.txt'), name)
      linkProfile(join(dir, 'profile'), join(dir, name), patch)
      assert.equal(fs.readFileSync(join(link, 'keep.txt'), 'utf8'), name)
    }
    assert.equal(fs.existsSync(join(dir, 'one', 'keep.txt')), true)
    // The adapter of the Linux screen helper is found from the profile too, when this build has it.
    const adapter = join(dir, 'profile', 'node_modules', ...SCREEN_ADAPTER.split('/'))
    linkProfile(join(dir, 'profile'), join(dir, 'two'), patch, join(dir, 'not there'))
    assert.equal(fs.existsSync(adapter), false)
    linkProfile(join(dir, 'profile'), join(dir, 'two'), patch, join(dir, 'one'))
    assert.equal(fs.readFileSync(join(adapter, 'keep.txt'), 'utf8'), 'one')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
