import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { nodeBinaryFor, resolvePaths, screenDriverFor } from '../paths.mjs'

function resources(withNode) {
  const root = mkdtempSync(join(tmpdir(), 'agentry-paths-'))
  mkdirSync(join(root, 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'lib'), { recursive: true })
  writeFileSync(join(root, 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'), '')
  if (withNode) { mkdirSync(join(root, 'node')); writeFileSync(join(root, 'node', 'node.exe'), '') }
  return root
}

test('win32 with a shipped node.exe: the API host gets it', () => {
  const root = resources(true)
  try {
    assert.equal(nodeBinaryFor(root, 'win32'), join(root, 'node', 'node.exe'))
    assert.equal(resolvePaths({ resources: root, platform: 'win32' }).nodeBinary, join(root, 'node', 'node.exe'))
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('linux and macOS never use it, even if the file is there', () => {
  const root = resources(true)
  try {
    for (const platform of ['linux', 'darwin']) assert.equal(resolvePaths({ resources: root, platform }).nodeBinary, undefined)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('win32 without the file: no node binary (Electron-as-node stays)', () => {
  const root = resources(false)
  try { assert.equal(resolvePaths({ resources: root, platform: 'win32' }).nodeBinary, undefined) } finally { rmSync(root, { recursive: true, force: true }) }
})

test('the screen helper is found only on Linux and only when the build shipped it', () => {
  const there = () => true
  assert.equal(screenDriverFor('/r', 'linux', there), '/r/cua/cua-driver')
  assert.equal(screenDriverFor('/r', 'linux', () => false), undefined)
  assert.equal(screenDriverFor('/r', 'win32', there), undefined)
  assert.equal(screenDriverFor('/r', 'darwin', there), undefined)
})
