import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handOverService, SECRET_NAME } from '../sandbox-service.mjs'
import { createSandboxSetup, dockerProblem, setupAction } from '../sandbox-setup.mjs'
import { hostEnv, BLANKED_NAMES } from '../env.mjs'
import { startAgentry } from '../children.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const KEY = 'sbk_0123456789abcdef'

function saved() {
  const stored = new Map([[SECRET_NAME, KEY]])
  let settings = { sandboxUrl: 'http://127.0.0.1:3090' }
  return { stored, settings: () => settings, deps: { secrets: { get: (n) => stored.get(n), delete: (n) => stored.delete(n) }, settings: () => settings, save: (change) => { settings = { ...settings, ...change } } } }
}

test('the service an older version kept is handed to the API once, as the one that holds the old sandboxes, then forgotten', async () => {
  const s = saved()
  const calls = []
  const call = async (...args) => { calls.push(args); return { status: 200, body: {} } }
  assert.equal(await handOverService({ ...s.deps, call }), 'done')
  assert.deepEqual(calls, [['POST', '/agents/sandbox-services', { name: 'Sandbox service', address: 'http://127.0.0.1:3090', key: KEY, holds_old: true }]])
  assert.equal(s.stored.size, 0)
  assert.equal(s.settings().sandboxUrl, null)
  assert.equal(await handOverService({ ...s.deps, call }), 'none')
  assert.equal(calls.length, 1)
})

test('a refused or failed hand-over keeps the saved service for the next start; one that is there already is done', async () => {
  for (const call of [async () => ({ status: 500, body: null }), async () => { throw new Error('off') }]) {
    const s = saved()
    assert.equal(await handOverService({ ...s.deps, call }), 'kept')
    assert.equal(s.stored.get(SECRET_NAME), KEY)
  }
  const s = saved()
  assert.equal(await handOverService({ ...s.deps, call: async () => ({ status: 400, body: { error: { code: 'sandbox_service_exists' } } }) }), 'done')
  assert.equal(s.stored.size, 0)
})

/** A Docker that answers from a table; `door` is the port of a service that is there already. */
function setup({ door, fails = {}, busy = [], call } = {}) {
  const ran = []
  const run = async (_command, args, { env }) => {
    const words = args.join(' ')
    ran.push({ words, env })
    for (const [part, out] of Object.entries(fails)) if (words.includes(part)) return { ok: false, out }
    if (args[0] === 'ps') return { ok: true, out: door ? 'abc123\n' : '' }
    if (args[0] === 'inspect') return { ok: true, out: JSON.stringify({ '8080/tcp': [{ HostIp: '127.0.0.1', HostPort: String(door) }] }) }
    if (words.includes('show-token')) return { ok: true, out: `${KEY}\n` }
    return { ok: true, out: '' }
  }
  const calls = []
  const made = createSandboxSetup({
    composeFile: '/app/compose.yaml', docker: () => '/usr/bin/docker', env: () => ({ PATH: '/usr/bin' }), run, tag: '9.9.9', log: () => {},
    call: call ?? (async (...args) => { calls.push(args); return { status: 200, body: {} } }),
    fetch: async () => new Response('{}'), isFree: async (port) => !busy.includes(port), wait: async () => {},
  })
  return { made, ran, calls }
}

test('Set up: downloads the pinned version, starts it on a free port of this computer, and connects it without showing the key', async () => {
  const { made, ran, calls } = setup({ busy: [3090] })
  assert.deepEqual(await setupAction(made, 'start'), { ok: true })
  await made.settled()
  assert.deepEqual(calls, [['POST', '/agents/sandbox-services', { name: 'Docker on this computer', address: 'http://127.0.0.1:3091', key: KEY }]])
  const up = ran.find((one) => one.words.endsWith('up -d'))
  assert.equal(up.env.AGENTRY_SANDBOX_TAG, '9.9.9')
  assert.equal(up.env.AGENTRY_SANDBOX_PORT, '3091')
  const state = await setupAction(made, 'state')
  assert.equal(state.progress.step, 'done')
  assert.equal(JSON.stringify(state).includes(KEY), false)
})

test('Set up takes over a service that is there on its own port, and gives a known one its new key', async () => {
  const calls = []
  const known = { id: 'sbs_1', address: 'http://127.0.0.1:4100' }
  const { made } = setup({ door: 4100, busy: [4100], call: async (method, path, body) => {
    calls.push([method, path, body])
    if (method === 'GET') return { status: 200, body: { data: [known] } }
    return path === '/agents/sandbox-services' ? { status: 400, body: { error: { code: 'sandbox_service_exists' } } } : { status: 200, body: {} }
  } })
  made.start()
  await made.settled()
  assert.deepEqual(calls.at(-1), ['POST', '/agents/sandbox-services/sbs_1', { key: KEY }])
  assert.equal((await made.state()).address, 'http://127.0.0.1:4100')
})

test('Set up stops at the step that failed and says why; without Docker nothing runs', async () => {
  const off = setup({ fails: { version: 'Cannot connect to the Docker daemon' } })
  off.made.start(); await off.made.settled()
  assert.deepEqual((await off.made.state()).progress, { step: 'docker', error: 'Docker is not running. Start it and try again.' })
  const gone = setup({ fails: { pull: 'manifest unknown' } })
  gone.made.start(); await gone.made.settled()
  assert.deepEqual((await gone.made.state()).progress, { step: 'download', error: 'The sandbox service of this version cannot be downloaded yet.' })
  assert.equal(gone.ran.some((one) => one.words.includes('up -d')), false)
  assert.match(dockerProblem('error getting credentials - err: exit status 1'), /saved sign-in/u)
  assert.match(dockerProblem('dial tcp: lookup ghcr.io: no such host'), /internet/u)
  const none = createSandboxSetup({ composeFile: 'x', docker: () => undefined, env: () => ({}), call: async () => assert.fail('called'), run: async () => assert.fail('ran') })
  none.start(); await none.settled()
  assert.equal((await none.state()).docker, 'missing')
  assert.deepEqual(await setupAction(none, 'down -v'), { error: 'unknown' })
})

test('the compose file opens the service to this computer only and never picks a version by itself', () => {
  const file = readFileSync(join(here, '..', 'sandbox-setup', 'compose.yaml'), 'utf8')
  assert.match(file, /"127\.0\.0\.1:\$\{AGENTRY_SANDBOX_PORT:-3090\}:8080"/u)
  assert.equal(file.includes('latest'), false)
})

test('the API child gets the host folders; no sandbox service, and nothing of it reaches the web child', { skip: process.platform === 'win32' }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'agentry-sbx-run-'))
  const out = join(root, 'out'); const apiPackage = join(root, 'api-pkg'); const webDir = join(root, 'web'); const fakeApi = join(root, 'fake-api.mjs')
  mkdirSync(out, { recursive: true }); mkdirSync(join(apiPackage, 'profiles'), { recursive: true }); mkdirSync(webDir, { recursive: true })
  writeFileSync(join(apiPackage, 'profiles', 'local.patch.yml'), '- id: agents-api\n')
  writeFileSync(join(webDir, 'server.mjs'), `import http from 'node:http'; import { writeFileSync } from 'node:fs'
writeFileSync(${JSON.stringify(out)} + '/web.json', JSON.stringify({ env: process.env }))
http.createServer((q, r) => r.end('ok')).listen(Number(process.argv[process.argv.indexOf('-p') + 1]), '127.0.0.1')`)
  writeFileSync(fakeApi, `import http from 'node:http'; import { readFileSync, writeFileSync } from 'node:fs'
const port = Number(process.argv[process.argv.indexOf('--port') + 1])
let initial = ''; try { initial = readFileSync('/proc/self/environ', 'utf8') } catch {}
writeFileSync(${JSON.stringify(out)} + '/api.json', JSON.stringify({ env: process.env, initial, argv: process.argv.slice(2) }))
http.createServer((q, r) => r.end('ok')).listen(port, '127.0.0.1')`)
  const paths = { source: 'checkouts', guard: join(here, '..', 'guard.mjs'), dsh: { args: [fakeApi] }, apiPackage, webDir, webArgs: [], webStandalone: true }
  const handle = await startAgentry({ resources: root, userData: join(root, 'u'), hostHome: '/home/real', hostSystem: { PATH: '/real/bin:/usr/bin' } }, { paths })
  try {
    await handle.ready
    const read = (n) => JSON.parse(readFileSync(join(out, n), 'utf8'))
    const api = read('api.json')
    assert.ok(!api.env.AGENTRY_SANDBOX_KEY)
    assert.equal(api.env.AGENTRY_HOST_HOME, '/home/real')
    assert.equal(api.env.AGENTRY_HOST_PATH, '/real/bin:/usr/bin')
    assert.equal(api.env.AGENTRY_APP_DATA_DIR, join(root, 'u'))
    assert.equal(api.env.HOME, join(root, 'u', 'home'))
    const web = read('web.json').env
    for (const name of ['AGENTRY_SANDBOX_URL', 'AGENTRY_SANDBOX_KEY', 'AGENTRY_HOST_HOME', 'AGENTRY_HOST_PATH']) assert.ok(!web[name], `${name} must not reach the web child`)
  } finally { await handle.stop(); rmSync(root, { recursive: true, force: true }) }
})

test('hostEnv carries the real home and PATH (and the Windows data folders), and the blanked names include the sandbox ones', () => {
  assert.deepEqual(hostEnv('linux', { home: '/h', userData: '/u', system: { PATH: '/a' } }), { AGENTRY_HOST_HOME: '/h', AGENTRY_APP_DATA_DIR: '/u', AGENTRY_HOST_PATH: '/a' })
  assert.deepEqual(hostEnv('win32', { home: 'C:\\Users\\U', userData: 'C:\\D', system: { Path: 'C:\\x', APPDATA: 'C:\\R', LOCALAPPDATA: 'C:\\L' } }),
    { AGENTRY_HOST_HOME: 'C:\\Users\\U', AGENTRY_APP_DATA_DIR: 'C:\\D', AGENTRY_HOST_PATH: 'C:\\x', AGENTRY_HOST_APPDATA: 'C:\\R', AGENTRY_HOST_LOCALAPPDATA: 'C:\\L' })
  const withSystem = hostEnv('win32', { home: 'C:\\U', userData: 'C:\\D', system: { SystemDrive: 'C:', ProgramFiles: 'C:\\PF', DEEPSEEK_API_KEY: 'leak' } })
  assert.deepEqual(JSON.parse(withSystem.AGENTRY_HOST_SYSTEM), { SystemDrive: 'C:', ProgramFiles: 'C:\\PF' })
  assert.ok(BLANKED_NAMES.includes('AGENTRY_SANDBOX_URL') && BLANKED_NAMES.includes('AGENTRY_SANDBOX_KEY'))
})
