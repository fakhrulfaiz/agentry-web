import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loginShellPath, mergePaths } from '../shell-path.mjs'

test('reads the PATH between markers and ignores shell chatter', () => {
  const run = () => 'motd noise\n__P__/home/u/.local/bin:/usr/bin__P__'
  assert.equal(loginShellPath('linux', { shell: '/bin/bash', run }), '/home/u/.local/bin:/usr/bin')
})

test('gives nothing on Windows, without a shell, or when the shell fails', () => {
  assert.equal(loginShellPath('win32', { shell: 'x', run: () => '__P__a__P__' }), undefined)
  assert.equal(loginShellPath('linux', { shell: '', run: () => '' }), undefined)
  assert.equal(loginShellPath('linux', { shell: '/bin/zsh', run: () => { throw new Error('timeout') } }), undefined)
})

test('merge puts the shell PATH first and drops repeats', () => {
  assert.equal(mergePaths('/a:/b', '/b:/c'), '/a:/b:/c')
  assert.equal(mergePaths(undefined, '/c'), '/c')
})
