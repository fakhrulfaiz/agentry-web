import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The app's browser address and token reach the API on its start-up line only, never its environment.
test('guard takes the browser from the start-up line and children sends it to the API child only', () => {
  const guard = readFileSync(new URL('../guard.mjs', import.meta.url), 'utf8')
  assert.match(guard, /process\.env\.AGENTRY_BROWSER_URL = config\.browser\.url/)
  const children = readFileSync(new URL('../children.mjs', import.meta.url), 'utf8')
  assert.match(children, /const apiStdinLine[\s\S]*opts\.browser/)
  assert.doesNotMatch(children, /AGENTRY_BROWSER_TOKEN/)
})

// The Linux screen helper's path and the desktop session reach the API the same way, and the guard sets only known names.
test('guard takes the screen helper from the start-up line and children sends it to the API child only', () => {
  const guard = readFileSync(new URL('../guard.mjs', import.meta.url), 'utf8')
  assert.match(guard, /process\.env\.AGENTRY_CUA_DRIVER = config\.cuaDriver\.path/)
  // Only the known session names and two driver switches (cua-env.node-test.mjs).
  assert.match(guard, /Object\.assign\(process\.env, cuaEnv\(config\.cuaDriver\.env\)\)/)
  const children = readFileSync(new URL('../children.mjs', import.meta.url), 'utf8')
  assert.match(children, /const apiStdinLine[\s\S]*opts\.cuaDriver/)
  assert.doesNotMatch(children, /AGENTRY_CUA_DRIVER/)
})
