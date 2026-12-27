import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, win32 } from 'node:path'
import { test } from 'node:test'
import { createFolders, isInside, isSecret, refusal } from '../share-folders.mjs'

async function setup(change = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'agentry-folder-')))
  const root = join(base, 'home', 'Reports')
  mkdirSync(join(root, 'sub'), { recursive: true })
  writeFileSync(join(base, 'secret.txt'), 'outside')
  writeFileSync(join(root, 'a.txt'), 'one\nTwo budget\n')
  writeFileSync(join(root, '.env.local'), 'KEY=1')
  writeFileSync(join(root, '.gitignore'), 'build/\n*.log\n')
  writeFileSync(join(root, 'x.log'), 'budget')
  symlinkSync(base, join(root, 'way-out'))
  symlinkSync(join(root, '.env.local'), join(root, 'plain.txt'))
  const folders = createFolders({ keptDir: join(base, 'kept'), home: join(base, 'home') })
  const { folder } = await folders.add(root)
  Object.assign(folder, change)
  const ask = async (action, args) => {
    const { status, body } = await folders.handle(folder, action, args, new AbortController().signal)
    return { status, text: typeof body === 'string' ? body : Buffer.concat(body).toString() }
  }
  const versionOf = async (path) => JSON.parse((await ask('read', { path })).text.split('\n')[0]).version
  return { base, root, folder, folders, ask, versionOf }
}

test('nothing outside the folder, no keys, and nothing .gitignore leaves out can be read', async () => {
  const t = await setup()
  assert.match((await t.ask('read', { path: 'a.txt' })).text, /"size":15\}\none\nTwo/)
  for (const path of ['../../secret.txt', 'sub/../../../secret.txt', join(t.base, 'secret.txt'), 'way-out/secret.txt', '.env.local', '.ENV', 'plain.txt', 'x.log', 'a.txt\0', '.git/config']) {
    const { status } = await t.ask('read', { path })
    assert.ok([400, 403, 404].includes(status), `${path} answered ${status}`)
  }
  assert.deepEqual(JSON.parse((await t.ask('list', { deep: true })).text).entries.map((e) => e.path), ['.gitignore', 'a.txt', 'sub'])
  assert.deepEqual(JSON.parse((await t.ask('search', { query: 'BUDGET', in_text: true })).text).found, [{ path: 'a.txt', line: 2, text: 'Two budget' }])
  Object.assign(t.folder, { all: true })
  assert.equal((await t.ask('read', { path: 'x.log' })).status, 200)
  assert.equal((await t.ask('read', { path: '.env.local' })).status, 403)
})

test('a write needs the right version, keeps the old file for 7 days, and never leaves the folder', async () => {
  const t = await setup({ write: true })
  const content = Buffer.from('new').toString('base64')
  assert.equal((await t.ask('write', { path: 'a.txt', content })).status, 409)
  const version = await t.versionOf('a.txt')
  writeFileSync(join(t.root, 'a.txt'), 'the person typed')
  assert.equal((await t.ask('write', { path: 'a.txt', version, content })).status, 409)
  assert.equal(readFileSync(join(t.root, 'a.txt'), 'utf8'), 'the person typed')
  assert.equal((await t.ask('write', { path: 'a.txt', version: await t.versionOf('a.txt'), content })).status, 200)
  assert.equal(readFileSync(join(t.root, 'a.txt'), 'utf8'), 'new')
  const kept = join(t.base, 'kept', t.folder.id)
  assert.equal(readFileSync(join(kept, readdirSync(kept)[0], 'a.txt'), 'utf8'), 'the person typed')
  assert.equal((await t.ask('write', { path: 'new/deep/b.txt', content })).status, 200)
  for (const path of ['way-out/c.txt', 'way-out/new/c.txt', '../c.txt', '.git/hooks/pre-commit', '.env', '']) assert.ok([400, 403].includes((await t.ask('write', { path, content })).status), path)
  const old = new Date(Date.now() - 8 * 24 * 3_600_000)
  utimesSync(join(kept, readdirSync(kept)[0]), old, old)
  await t.folders.tidy()
  assert.equal(readdirSync(kept).length, 0)
  Object.assign(t.folder, { write: false })
  assert.equal((await t.ask('write', { path: 'd.txt', content })).status, 403)
})

test('a drive, the home folder, system folders and settings are not shared', async () => {
  const at = (path) => refusal(path, { home: '/home/me', platform: 'linux', own: ['/home/me/Agentry/data'] })
  for (const path of ['/', '/home', '/home/me', '/etc', '/usr/share/x', '/home/me/.config', '/home/me/a/.ssh', '/home/me/Agentry']) assert.ok(at(path), path)
  assert.equal(at('/home/me/Documents'), undefined)
  assert.equal(at('/mnt/d/work'), undefined)
  const win = (path) => refusal(path, { home: 'C:\\Users\\Me', platform: 'win32' })
  for (const path of ['C:\\', 'D:\\', 'C:\\Users', 'c:\\users\\me', 'C:\\WINDOWS\\Temp', 'C:\\Program Files\\x', 'C:\\Users\\Me\\AppData\\Roaming\\x', '\\\\server\\share\\']) assert.ok(win(path), path)
  assert.equal(win('C:\\Users\\Me\\Documents'), undefined)
  assert.equal(win('D:\\work'), undefined)
  // Real paths are compared as Windows does, without looking at letter case.
  assert.equal(isInside('C:\\Work', 'c:\\work\\A.txt', win32), true)
  assert.equal(isInside('C:\\Work', 'C:\\Work2\\a.txt', win32), false)
  assert.equal(isInside('C:\\Work', 'D:\\a.txt', win32), false)
  assert.equal(isSecret('x/.SSH/config'), true)
  assert.equal(isSecret('docs/keys.md'), false)
})
