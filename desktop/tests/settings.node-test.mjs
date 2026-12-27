import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadSettings, saveSettings } from '../settings.mjs'

test('settings default to bots on and autostart on', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-set-'))
  const s = loadSettings(dir)
  assert.deepEqual([s.features, s.autostart, s.firstRun], [['bots'], true, true])
})

test('saved settings come back, unknown features are dropped, a broken file gives defaults', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-set-'))
  saveSettings(dir, { features: [], autostart: false, setupDone: true })
  assert.deepEqual(loadSettings(dir), { features: [], autostart: false, setupDone: true, workspaceRoot: null, workspaceGranted: null, sandboxUrl: null, hostedPort: null, ui: 'both', setupSeen: 0, capture: false, share: false, home: 'local', shareWindows: null, deviceId: null, direct: null, move: null, firstRun: false })
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ features: ['bots', 'nope'] }))
  assert.deepEqual(loadSettings(dir).features, ['bots'])
  writeFileSync(join(dir, 'settings.json'), '{not json')
  assert.deepEqual(loadSettings(dir).features, ['bots'])
})

test('workspaceRoot is kept as saved and anything else is null', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-set-'))
  saveSettings(dir, { features: ['bots'], autostart: true, setupDone: true, workspaceRoot: '/home/me/Documents/Agentry' })
  assert.equal(loadSettings(dir).workspaceRoot, '/home/me/Documents/Agentry')
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ workspaceRoot: 42 }))
  assert.equal(loadSettings(dir).workspaceRoot, null)
})
