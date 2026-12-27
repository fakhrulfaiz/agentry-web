import assert from 'node:assert/strict'
import { test } from 'node:test'
import { grantFolder } from '../folder-access.mjs'

const env = { SystemRoot: 'C:\\Windows', USERNAME: 'Ana', USERDOMAIN: 'LAPTOP' }
const recorder = (error = null) => {
  const calls = []
  return { calls, run: (file, args, _options, done) => { calls.push([file, args]); done(error) } }
}

test('Windows: the person gets full control of the workspace folder and what is in it', async () => {
  const { calls, run } = recorder()
  assert.equal(await grantFolder('E:\\Agentry', { platform: 'win32', env, run }), true)
  assert.deepEqual(calls, [['C:\\Windows\\System32\\icacls.exe', ['E:\\Agentry', '/grant', 'LAPTOP\\Ana:(OI)(CI)F', '/C', '/Q']]])
})

test('nothing runs off Windows, on a network share, or without a user name', async () => {
  const { calls, run } = recorder()
  assert.equal(await grantFolder('/home/ana/Agentry', { platform: 'linux', env, run }), false)
  assert.equal(await grantFolder('\\\\nas\\team\\Agentry', { platform: 'win32', env, run }), false)
  assert.equal(await grantFolder('E:\\Agentry', { platform: 'win32', env: { SystemRoot: 'C:\\Windows' }, run }), false)
  assert.deepEqual(calls, [])
})

test('a refused grant reports false instead of throwing', async () => {
  assert.equal(await grantFolder('E:\\Agentry', { platform: 'win32', env, run: recorder(new Error('Access is denied')).run }), false)
})
