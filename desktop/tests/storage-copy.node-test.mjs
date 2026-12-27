import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { keepOldStorages, KEPT_FOLDER } from '../storage-copy.mjs'

test('keeps the files 0.4 rewrites, once, and only in their old form', t => {
  const home = mkdtempSync(join(tmpdir(), 'storages-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  assert.deepEqual(keepOldStorages(home), []) // a new install has none
  mkdirSync(join(home, 'storages'))
  const write = (name, version, mark) => writeFileSync(join(home, 'storages', name), JSON.stringify({ unit: { name, version }, mark }))
  write('schedule.json', 2, 'mine')
  write('workspace.json', 3, 'new')
  assert.deepEqual(keepOldStorages(home), ['schedule.json'])
  write('schedule.json', 3, 'rewritten')
  assert.deepEqual(keepOldStorages(home), [])
  assert.equal(JSON.parse(readFileSync(join(home, KEPT_FOLDER, 'schedule.json'), 'utf8')).mark, 'mine')
})
