import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHome, ownServerId } from '../home.mjs'
import { keyOrCode } from '../firstrun.mjs'
import { loadSettings } from '../settings.mjs'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function rig({ home = 'c1', share = false, active = 'c1', awake = true, busy = async () => false } = {}) {
  const settings = { home, share }
  const at = { id: active }
  const log = []
  const handle = { isAwake: () => awake, wake: async () => { awake = true; log.push('wake') }, sleep: async () => { awake = false; log.push('sleep') } }
  const it = createHome({
    settings: () => settings, save: (c) => Object.assign(settings, c), handle: () => handle, busy: () => busy(),
    connections: { get: (id) => (['local', 'c1'].includes(id) ? { id } : undefined), active: () => at },
    onAwake: () => log.push('beside'), onAsleep: () => { log.push('beside ends') }, onChange: () => {}, restMs: 5, lookAgainMs: 5,
  })
  return { it, settings, at, log, isAwake: () => awake }
}

test('with a server as home this computer sleeps, wakes when it is shown, and sleeps again after', async () => {
  const { it, at, log, isAwake } = rig()
  assert.equal(it.startsAwake(), false)
  it.awake(); it.consider(); await wait(30)
  assert.deepEqual(log, ['beside', 'beside ends', 'sleep'])
  at.id = 'local'
  await it.wake(); it.consider(); await wait(30)
  assert.equal(isAwake(), true)
  assert.deepEqual(log.slice(3), ['wake', 'beside'])
})

test('it stays awake while it is home, shared with other computers, or still working', async () => {
  for (const kept of [{ home: 'local' }, { home: null }, { share: true }, { busy: async () => true }]) {
    const { it, isAwake } = rig(kept)
    it.consider({ now: true }); await wait(20)
    assert.equal(isAwake(), true, JSON.stringify(Object.keys(kept)))
    it.stop()
  }
})

test('a home whose server was removed is this computer again', () => {
  assert.equal(rig({ home: 'gone' }).it.id(), 'local')
})

test('an app from before keeps working on this computer; only a new one asks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-home-'))
  assert.equal(loadSettings(dir).home, null)
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ setupDone: true }))
  assert.equal(loadSettings(dir).home, 'local')
  assert.equal(ownServerId(dir), undefined)
  mkdirSync(join(dir, 'data')); writeFileSync(join(dir, 'data', 'server-id'), 'abc\n')
  assert.equal(ownServerId(dir), 'abc')
})

test('one field takes a key or the code another computer shows', () => {
  assert.deepEqual(keyOrCode(' ABCD-EFGH-JKMN '), { code: 'ABCD-EFGH-JKMN', key: '' })
  assert.deepEqual(keyOrCode('agk_abc'), { key: 'agk_abc', code: '' })
})
