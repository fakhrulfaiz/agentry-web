import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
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
