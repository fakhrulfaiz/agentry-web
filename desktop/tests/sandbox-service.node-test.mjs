import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSecrets } from '../secrets.mjs'
import { loadSettings, saveSettings } from '../settings.mjs'
import { createSandboxService, parseSandboxAddress, SECRET_NAME, testSandboxService } from '../sandbox-service.mjs'
import { hostEnv, BLANKED_NAMES } from '../env.mjs'
import { startAgentry } from '../children.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const KEY = 'sbk_0123456789abcdef'
const reply = (status, body) => async () => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const fakeSafeStorage = { getSelectedStorageBackend: () => 'gnome_libsecret', isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(Buffer.from(s).toString('base64')), decryptString: (b) => Buffer.from(b.toString(), 'base64').toString() }

function service(dir, fetch) {
  const secrets = createSecrets({ safeStorage: fakeSafeStorage, dir: join(dir, 'secrets') })
  let settings = loadSettings(dir)
  const svc = createSandboxService({ secrets, settings: () => settings, save: (change) => { settings = { ...settings, ...change }; saveSettings(dir, settings) }, fetch })
  return { svc, secrets }
}

test('the address follows the server rules: https, or http on this computer or a Tailscale name', () => {
  assert.deepEqual(parseSandboxAddress('sandbox.example.com/v1/'), { url: 'https://sandbox.example.com' })
  assert.deepEqual(parseSandboxAddress('http://127.0.0.1:3090'), { url: 'http://127.0.0.1:3090' })
  assert.deepEqual(parseSandboxAddress('http://box.tail1234.ts.net:3090'), { url: 'http://box.tail1234.ts.net:3090' })
  assert.deepEqual(parseSandboxAddress('http://sandbox.example.com'), { error: 'insecure' })
  assert.deepEqual(parseSandboxAddress('https://u:p@sandbox.example.com'), { error: 'url-credentials' })
  assert.deepEqual(parseSandboxAddress(''), { error: 'invalid-url' })
})

test('Test tells unreachable, a rejected key and a server that is not a sandbox service apart', async () => {
  const url = 'https://sandbox.example.com'
  assert.deepEqual(await testSandboxService({ url, key: KEY, fetch: reply(200, { object: 'limits', max: 3 }) }), { ok: true })
  assert.deepEqual(await testSandboxService({ url, key: KEY, fetch: reply(401, { error: 'no' }) }), { ok: false, error: 'key-rejected' })
  assert.deepEqual(await testSandboxService({ url, key: KEY, fetch: reply(200, { hello: 'web page' }) }), { ok: false, error: 'not-sandbox' })
  assert.deepEqual(await testSandboxService({ url, key: KEY, fetch: reply(404, {}) }), { ok: false, error: 'not-sandbox' })
  const refused = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }) }
  assert.deepEqual(await testSandboxService({ url, key: KEY, fetch: refused }), { ok: false, error: 'refused' })
  const slow = async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }) }
  assert.deepEqual(await testSandboxService({ url, key: KEY, fetch: slow }), { ok: false, error: 'timeout' })
})

test('the key is stored in the secrets store, never in settings.json, and nothing is saved when the test fails', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-sbx-'))
  try {
    const bad = service(dir, reply(401, {}))
    assert.deepEqual(await bad.svc.connect({ url: 'https://sandbox.example.com', key: KEY }), { ok: false, error: 'key-rejected' })
    assert.deepEqual(bad.svc.get(), { url: null, hasKey: false })
    const good = service(dir, reply(200, { object: 'limits' }))
    assert.equal((await good.svc.connect({ url: 'https://sandbox.example.com/v1', key: KEY })).ok, true)
    assert.deepEqual(good.svc.get(), { url: 'https://sandbox.example.com', hasKey: true })
    assert.equal(good.secrets.get(SECRET_NAME), KEY)
    assert.equal(readFileSync(join(dir, 'settings.json'), 'utf8').includes(KEY), false)
    for (const file of readdirSync(join(dir, 'secrets'))) assert.equal(readFileSync(join(dir, 'secrets', file)).toString().includes(KEY), false)
    assert.deepEqual(good.svc.launch(), { url: 'https://sandbox.example.com', key: KEY })
    good.svc.disconnect()
    assert.equal(good.svc.launch(), undefined)
    assert.equal(good.secrets.get(SECRET_NAME), undefined)
    assert.equal(loadSettings(dir).sandboxUrl, null)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('no service configured: status is none and the API gets nothing; a rejected key shows only as down', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-sbx-'))
  try {
    let status = 200
    const { svc } = service(dir, async () => new Response(JSON.stringify({ object: 'limits' }), { status }))
    assert.deepEqual(await svc.status(), { state: 'none' })
    assert.equal(svc.launch(), undefined)
    await svc.connect({ url: 'https://sandbox.example.com', key: KEY })
    assert.equal((await svc.status()).state, 'ok')
    status = 401
    assert.deepEqual(await svc.status(), { state: 'down', url: 'https://sandbox.example.com', error: 'key-rejected' })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('the API child is given the sandbox service in its own process only, and the host folders values', { skip: process.platform === 'win32' }, async () => {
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
  let service = { url: 'https://sandbox.example.com', key: KEY }
  const handle = await startAgentry({ resources: root, userData: join(root, 'u'), sandbox: () => service, hostHome: '/home/real', hostSystem: { PATH: '/real/bin:/usr/bin' } }, { paths })
  try {
    await handle.ready
    const read = (n) => JSON.parse(readFileSync(join(out, n), 'utf8'))
    const api = read('api.json')
    assert.equal(api.env.AGENTRY_SANDBOX_URL, 'https://sandbox.example.com')
    assert.equal(api.env.AGENTRY_SANDBOX_KEY, KEY)
    assert.equal(api.initial.includes(KEY), false, 'the key must not be in the spawn environment')
    assert.equal(api.argv.join(' ').includes(KEY), false)
    assert.equal(api.env.AGENTRY_HOST_HOME, '/home/real')
    assert.equal(api.env.AGENTRY_HOST_PATH, '/real/bin:/usr/bin')
    assert.equal(api.env.AGENTRY_APP_DATA_DIR, join(root, 'u'))
    assert.equal(api.env.HOME, join(root, 'u', 'home'))
    const web = read('web.json').env
    for (const name of ['AGENTRY_SANDBOX_URL', 'AGENTRY_SANDBOX_KEY', 'AGENTRY_HOST_HOME', 'AGENTRY_HOST_PATH']) assert.ok(!web[name], `${name} must not reach the web child`)
    // Disconnected: the API restarts without it.
    service = undefined
    rmSync(join(out, 'api.json'))
    await handle.updateSandbox()
    for (let i = 0; i < 50; i += 1) { try { readFileSync(join(out, 'api.json')); break } catch { await new Promise((r) => setTimeout(r, 100)) } }
    assert.ok(!read('api.json').env.AGENTRY_SANDBOX_KEY)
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

test('a key shared by several owners works: the test says whose sandboxes are meant, as the API does', async () => {
  const strict = async (_url, init) => (init.headers['x-agentry-owner'] === 'local'
    ? new Response(JSON.stringify({ object: 'limits' }), { status: 200 })
    : new Response(JSON.stringify({ error: { code: 'owner_required' } }), { status: 400 }))
  assert.deepEqual(await testSandboxService({ url: 'http://127.0.0.1:3090', key: KEY, fetch: strict }), { ok: true })
})
