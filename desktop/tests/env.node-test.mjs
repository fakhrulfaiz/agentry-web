import { test } from 'node:test'
import assert from 'node:assert/strict'
import { childEnv, baseEnv, BLANKED_NAMES } from '../env.mjs'

test('childEnv drops every inherited variable and blanks the listed names', () => {
  process.env.DEEPSEEK_API_KEY = 'shell-secret'
  process.env.AGENTRY_API_URL = 'http://shell'
  process.env.DATABASE_URL = 'postgres://shell'
  const env = childEnv({ PATH: '/usr/bin', HOME: '/h' }, ['AGENTRY_DEV_KEY', 'DEEPSEEK_API_KEY'])
  assert.deepEqual(env, { AGENTRY_DEV_KEY: '', DEEPSEEK_API_KEY: '', PATH: '/usr/bin', HOME: '/h' })
  assert.equal(JSON.stringify(env).includes('shell'), false)
})

test('an allowed name wins over the blank list', () => {
  assert.equal(childEnv({ DEEPSEEK_API_KEY: 'k' }, BLANKED_NAMES).DEEPSEEK_API_KEY, 'k')
})

test('baseEnv holds only a fixed path off Windows', () => {
  assert.deepEqual(Object.keys(baseEnv('linux', { SECRET: 'x' })), ['PATH'])
  assert.deepEqual(Object.keys(baseEnv('darwin', { SECRET: 'x' })), ['PATH'])
  assert.equal('SECRET' in baseEnv('win32', { SECRET: 'x', SystemRoot: 'C:\\W' }), false)
})
