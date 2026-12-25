import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createScreenEscape } from '../screen-escape.mjs'

test('Escape twice is listened for only while a bot uses the screen, and stops it', async () => {
  let now = { busy: false, stopped: false }
  let press
  const screen = { get: () => now, stop: async (on) => { now = { ...now, stopped: on } } }
  const make = (platform) => createScreenEscape({ electron: {}, dir: '/x', screen, platform, load: async () => ({ onEscapeTwice: ({ run }) => { press = run; return () => { press = undefined } } }) })
  const e = make('win32')
  await e.sync()
  assert.equal(press, undefined)
  now = { busy: true, stopped: false }
  await make('linux').sync()
  assert.equal(press, undefined)
  await e.sync()
  press()
  assert.equal(now.stopped, true)
  await e.sync()
  assert.equal(press, undefined)
})
