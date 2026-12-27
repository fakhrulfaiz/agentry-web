import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, chmodSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkChoice, defaultWorkspace, parseFolder, prepareWorkspace, relation, workspaceMessage } from '../workspace.mjs'

const W = 'win32'

test('Windows: drive letters, forward slashes and trailing separators become one normal path', () => {
  assert.deepEqual(parseFolder('C:\\Users\\Me\\Documents\\Agentry', W), { path: 'C:\\Users\\Me\\Documents\\Agentry' })
  assert.deepEqual(parseFolder('C:/Users/Me/Agentry/', W), { path: 'C:\\Users\\Me\\Agentry' })
  assert.deepEqual(parseFolder('  "D:\\Work\\..\\Agentry\\\\"  ', W), { path: 'D:\\Agentry' })
})

test('Windows: UNC shares work, a bare share or device path does not', () => {
  assert.deepEqual(parseFolder('\\\\nas\\team\\Agentry', W), { path: '\\\\nas\\team\\Agentry' })
  assert.deepEqual(parseFolder('//nas/team/Agentry', W), { path: '\\\\nas\\team\\Agentry' })
  assert.equal(parseFolder('\\\\nas', W).error, 'relative')
  assert.equal(parseFolder('\\\\nas\\team', W).error, 'root')
  assert.equal(parseFolder('\\\\?\\C:\\x', W).error, 'invalid')
  assert.equal(parseFolder('\\\\.\\pipe\\x', W).error, 'invalid')
})

test('Windows: relative, drive-relative, rooted-without-drive, drive roots and bad names are refused', () => {
  assert.equal(parseFolder('Agentry', W).error, 'relative')
  assert.equal(parseFolder('C:Agentry', W).error, 'relative')
  assert.equal(parseFolder('\\Users\\Me', W).error, 'relative')
  assert.equal(parseFolder('C:\\', W).error, 'root')
  assert.equal(parseFolder('C:', W).error, 'relative')
  assert.equal(parseFolder('C:\\a\\NUL', W).error, 'invalid')
  assert.equal(parseFolder('C:\\a\\b?c', W).error, 'invalid')
  assert.equal(parseFolder('C:\\a\\name.', W).error, 'invalid')
  assert.equal(parseFolder('', W).error, 'empty')
  assert.equal(parseFolder(42, W).error, 'empty')
})

test('POSIX: needs an absolute path, drops trailing slashes, refuses /', () => {
  assert.deepEqual(parseFolder('/home/me/Documents/Agentry/', 'linux'), { path: '/home/me/Documents/Agentry' })
  assert.equal(parseFolder('Documents/Agentry', 'linux').error, 'relative')
  assert.equal(parseFolder('/', 'linux').error, 'root')
  assert.equal(parseFolder('C:\\x', 'linux').error, 'relative')
})

test('Windows paths compare without case and across drives and shares', () => {
  assert.equal(relation('C:\\Users\\Me\\AppData\\Roaming\\Agentry', 'c:\\users\\me\\appdata\\roaming\\AGENTRY', W), 'same')
  assert.equal(relation('C:\\Users\\Me\\AppData\\Roaming\\Agentry\\ws', 'C:\\Users\\Me\\AppData\\Roaming\\Agentry', W), 'inside')
  assert.equal(relation('C:\\Users\\Me', 'C:\\Users\\Me\\AppData\\Roaming\\Agentry', W), 'contains')
  assert.equal(relation('D:\\Users\\Me\\AppData\\Roaming\\Agentry', 'C:\\Users\\Me\\AppData\\Roaming\\Agentry', W), 'none')
  assert.equal(relation('C:\\Users\\Me\\AppData\\Roaming\\Agentry2', 'C:\\Users\\Me\\AppData\\Roaming\\Agentry', W), 'none')
  assert.equal(relation('\\\\nas\\team\\a', '\\\\nas\\team\\a\\b', W), 'contains')
  assert.equal(relation('/Users/Me/Library/Application Support/Agentry', '/users/me/library/application support/agentry', 'darwin'), 'same')
  assert.equal(relation('/home/me/Agentry', '/home/me/agentry', 'linux'), 'none')
})

test('the data folder is refused when chosen, inside the choice, or around it (Windows and POSIX)', () => {
  const data = 'C:\\Users\\Me\\AppData\\Roaming\\Agentry'
  assert.equal(checkChoice(data, data, W).error, 'is-data')
  assert.equal(checkChoice(`${data}\\workspaces`, data, W).error, 'inside-data')
  assert.equal(checkChoice('C:\\Users\\Me', data, W).error, 'contains-data')
  assert.equal(checkChoice('C:\\Users\\Me\\AppData', data, W).error, 'contains-data')
  assert.deepEqual(checkChoice('C:\\Users\\Me\\Documents\\Agentry', data, W), { path: 'C:\\Users\\Me\\Documents\\Agentry' })
  assert.equal(checkChoice('/home/me/.config/Agentry/workspaces', '/home/me/.config/Agentry', 'linux').error, 'inside-data')
  assert.equal(checkChoice('/home/me', '/home/me/.config/Agentry', 'linux').error, 'contains-data')
  assert.equal(workspaceMessage('contains-data'), 'That folder contains Agentry\'s own data folder')
})

test('the default is <Documents>/Agentry on each platform', () => {
  assert.equal(defaultWorkspace('C:\\Users\\Me\\Documents', W), 'C:\\Users\\Me\\Documents\\Agentry')
  assert.equal(defaultWorkspace('/home/me/Documents', 'linux'), '/home/me/Documents/Agentry')
})

test('prepareWorkspace makes a missing folder, proves it is writable and leaves nothing behind', () => {
  const base = mkdtempSync(join(tmpdir(), 'agentry-ws-'))
  const data = join(base, 'data')
  mkdirSync(data)
  const target = join(base, 'Documents', 'Agentry')
  assert.deepEqual(prepareWorkspace({ chosen: target, dataDir: data, platform: 'linux' }), { path: target })
  assert.deepEqual(readdirSync(target), [])
})

test('prepareWorkspace refuses a file, an unwritable folder and a link into the data folder', { skip: process.getuid?.() === 0 }, () => {
  const base = mkdtempSync(join(tmpdir(), 'agentry-ws-'))
  const data = join(base, 'data')
  mkdirSync(data)
  const file = join(base, 'a-file')
  writeFileSync(file, 'x')
  assert.equal(prepareWorkspace({ chosen: file, dataDir: data, platform: 'linux' }).error, 'not-directory')
  const locked = join(base, 'locked')
  mkdirSync(locked)
  chmodSync(locked, 0o500)
  assert.equal(prepareWorkspace({ chosen: locked, dataDir: data, platform: 'linux' }).error, 'not-writable')
  assert.equal(prepareWorkspace({ chosen: join(locked, 'inner'), dataDir: data, platform: 'linux' }).error, 'cannot-create')
  chmodSync(locked, 0o700)
  const link = join(base, 'link')
  symlinkSync(data, link)
  assert.equal(prepareWorkspace({ chosen: link, dataDir: data, platform: 'linux' }).error, 'is-data')
  assert.equal(prepareWorkspace({ chosen: join(link, 'sub'), dataDir: data, platform: 'linux' }).error, 'inside-data')
  assert.equal(existsSync(join(data, 'sub')), false)
})
