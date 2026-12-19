import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const guard = join(dirname(fileURLToPath(import.meta.url)), '..', 'guard.mjs')
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

test('a child exits within seconds when the shell that started it is killed', { skip: process.platform === 'win32' }, async () => {
  // The "shell": starts a child that loads the guard (and a grandchild), prints their pids, then waits.
  const shell = spawn(process.execPath, ['-e', `
    const { spawn } = require('node:child_process')
    const c = spawn(process.execPath, ['--import', ${JSON.stringify(guard)}, '-e',
      "const {spawn}=require('node:child_process');const g=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});console.log(process.pid+' '+g.pid);setInterval(()=>{},1000)"],
      { detached: true, stdio: ['ignore', 'pipe', 'ignore'], env: { AGENTRY_PARENT_PID: String(process.pid), AGENTRY_GUARD_GROUP: '1' } })
    c.stdout.on('data', (d) => { console.log(String(d).trim()) })
    setInterval(() => {}, 1000)
  `], { stdio: ['ignore', 'pipe', 'inherit'] })
  const [child, grandchild] = await new Promise((resolve) => shell.stdout.once('data', (d) => resolve(String(d).trim().split(' ').map(Number))))
  assert.ok(alive(child) && alive(grandchild))
  process.kill(shell.pid, 'SIGKILL')
  const deadline = Date.now() + 8000
  while ((alive(child) || alive(grandchild)) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200))
  assert.equal(alive(child), false)
  assert.equal(alive(grandchild), false)
})

test('a process the child forks does not wait for the start-up line or exit without it', async () => {
  // The test stands for the shell: it starts the child, which forks a helper that inherits the guard and its environment.
  const { stdout } = await new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', guard, '-e', `
      const { spawn } = require('node:child_process')
      const helper = spawn(process.execPath, process.execArgv.concat(['-e', "setTimeout(() => { console.log('helper-alive'); process.exit(0) }, 1500)"]), { stdio: ['ignore', 'pipe', 'pipe'] })
      helper.stdout.on('data', (d) => process.stdout.write(d))
      helper.stderr.on('data', (d) => process.stdout.write(d))
      helper.on('exit', (c) => { console.log('helper-exit ' + c); process.exit(0) })
    `], { env: { AGENTRY_STDIN_CONFIG: '1', AGENTRY_PARENT_PID: String(process.pid) }, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { out += d })
    child.stdin.write(`${JSON.stringify({ token: 'x'.repeat(32), attach: [] })}\n`)
    setTimeout(() => child.kill(), 8000).unref()
    child.on('close', () => resolve({ stdout: out }))
  })
  assert.match(stdout, /helper-alive/)
  assert.match(stdout, /helper-exit 0/)
  assert.doesNotMatch(stdout, /stdin closed/)
})

test('a worker thread of the child does not wait for the start-up line or end the process', async () => {
  const workerFile = join(mkdtempSync(join(tmpdir(), 'agentry-guard-')), 'worker.mjs')
  writeFileSync(workerFile, "console.log('worker-alive')\n")
  const { stdout } = await new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', guard, '-e', `
      const { Worker } = require('node:worker_threads')
      const w = new Worker(${JSON.stringify(workerFile)})
      w.on('exit', (c) => { console.log('worker-exit ' + c); process.exit(0) })
    `], { env: { AGENTRY_STDIN_CONFIG: '1', AGENTRY_PARENT_PID: String(process.pid) }, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { out += d })
    child.stdin.write(`${JSON.stringify({ token: 'x'.repeat(32), attach: [] })}\n`)
    setTimeout(() => child.kill(), 8000).unref()
    child.on('close', () => resolve({ stdout: out }))
  })
  assert.match(stdout, /worker-exit 0/)
  assert.doesNotMatch(stdout, /stdin closed/)
})
