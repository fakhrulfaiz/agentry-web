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
