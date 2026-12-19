import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setAutostart } from '../autostart.mjs'

test('Linux autostart writes and removes the .desktop file', () => {
  const home = mkdtempSync(join(tmpdir(), 'agentry-auto-'))
  const file = join(home, '.config', 'autostart', 'agentry.desktop')
  setAutostart(true, 'linux', { app: {}, fs, home, exec: '/opt/Agentry/agentry' })
  assert.ok(existsSync(file))
  assert.match(readFileSync(file, 'utf8'), /Exec="\/opt\/Agentry\/agentry" --hidden/)
  setAutostart(false, 'linux', { app: {}, fs, home })
  assert.equal(existsSync(file), false)
  fs.rmSync(home, { recursive: true, force: true })
})

test('Windows and macOS use the login item', () => {
  for (const platform of ['win32', 'darwin']) {
    const calls = []
    setAutostart(true, platform, { app: { setLoginItemSettings: (s) => calls.push(s) }, fs, home: '/nowhere' })
    setAutostart(false, platform, { app: { setLoginItemSettings: (s) => calls.push(s) }, fs, home: '/nowhere' })
    assert.deepEqual(calls.map((c) => c.openAtLogin), [true, false])
  }
})
