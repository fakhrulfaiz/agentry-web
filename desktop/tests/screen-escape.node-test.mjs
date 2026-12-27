import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createScreenEscape, stopKeyAction } from '../screen-escape.mjs'

test('Escape twice is listened for only while a bot uses the screen, and stops it', async () => {
  let now = { busy: false, stopped: false }
  let press
  const screen = { get: () => now, stop: async (on) => { now = { ...now, stopped: on } } }
  const make = (platform) => createScreenEscape({ electron: {}, dir: '/x', screen, platform, load: async () => ({ onEscapeTwice: ({ run }) => { press = run; return () => { press = undefined } } }) })
  const e = make('win32')
  await e.sync()
  assert.equal(press, undefined)
  now = { busy: true, stopped: false }
  await make('darwin').sync()
  assert.equal(press, undefined)
  await e.sync()
  press()
  assert.equal(now.stopped, true)
  await e.sync()
  assert.equal(press, undefined)
})

test('on Linux the shortcut of GNOME stops a bot, and Settings can add it', async () => {
  let now = { busy: true, stopped: false }
  let press
  const screen = { get: () => now, stop: async (on) => { now = { ...now, stopped: on } } }
  const e = createScreenEscape({ electron: {}, dir: '/x', screen, platform: 'linux', load: async () => ({ onStopKey: (run) => { press = run; return () => { press = undefined } } }) })
  await e.sync()
  press()
  assert.equal(now.stopped, true)
  await e.sync()
  assert.equal(press, undefined)
  let added = ''
  const load = async () => ({ STOP_KEY: 'A+B', createStopKey: () => ({ state: async () => added, add: async () => { added = 'A+B' } }) })
  assert.deepEqual(await stopKeyAction('state', { dir: '/x', platform: 'linux', load }), { now: '', keys: 'A+B' })
  assert.deepEqual(await stopKeyAction('add', { dir: '/x', platform: 'linux', load }), { now: 'A+B', keys: 'A+B' })
  assert.equal(await stopKeyAction('state', { dir: '/x', platform: 'win32', load }), null)
})
