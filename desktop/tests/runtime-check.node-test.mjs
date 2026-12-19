import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runtimeProblem } from '../runtime-check.mjs'
import { readFileSync } from 'node:fs'

test('only the Electron builds DSH accepts pass', () => {
  assert.equal(runtimeProblem('44.11.5'), null)
  assert.match(runtimeProblem('45.8.2'), /not supported/)
  assert.match(runtimeProblem('43.5.0'), /not supported/)
  assert.match(runtimeProblem(undefined), /inside Electron/)
})

test('the pinned Electron is one of them', () => {
  const pinned = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).devDependencies.electron
  assert.equal(runtimeProblem(pinned), null)
})
