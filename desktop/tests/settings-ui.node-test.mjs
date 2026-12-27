import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadSettings, saveSettings } from '../settings.mjs'
import { trayTemplate } from '../tray.mjs'

test('what the window shows is remembered and anything unknown is both', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-ui-'))
  assert.equal(loadSettings(dir).ui, 'both')
  saveSettings(dir, { ...loadSettings(dir), ui: 'bots' })
  assert.equal(loadSettings(dir).ui, 'bots')
  saveSettings(dir, { ...loadSettings(dir), ui: 'nonsense' })
  assert.equal(loadSettings(dir).ui, 'both')
})

test('the tray has a Show menu with the current choice checked', () => {
  const picked = []
  const menu = trayTemplate({ autostart: false, features: [], known: [], ui: 'chat', handlers: { ui: (id) => picked.push(id) } })
  const show = menu.find((item) => item.label === 'Show')
  assert.deepEqual(show.submenu.map((item) => [item.label, item.checked]), [['Chats and bots', false], ['Chats and agents only', true], ['Bots only', false]])
  show.submenu[2].click()
  assert.deepEqual(picked, ['bots'])
})

test('setup finished before the Show and Brain steps asks for them again, once', async () => {
  const { SETUP_VERSION } = await import('../settings.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'agentry-seen-'))
  saveSettings(dir, { ...loadSettings(dir), setupDone: true })
  assert.ok(loadSettings(dir).setupSeen < SETUP_VERSION)
  saveSettings(dir, { ...loadSettings(dir), setupSeen: SETUP_VERSION })
  assert.equal(loadSettings(dir).setupSeen, SETUP_VERSION)
})
