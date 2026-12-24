import { test } from 'node:test'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { supervise } from '../supervisor.mjs'
import { freePort } from '../ports.mjs'

function fakeSpawner() {
  const children = []
  const spawn = () => {
    const child = Object.assign(new EventEmitter(), {
      pid: 900000 + children.length,
      kill() { child.emit('exit', null, 'SIGTERM') },
    })
    children.push(child)
    return child
  }
  return { spawn, children }
}
const spec = (onState) => ({ name: 't', command: 'x', args: [], env: {}, cwd: '.', onState })

test('backoff runs 1s 2s 4s then 5min', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const { spawn, children } = fakeSpawner()
  const seen = []
  const sup = supervise(spec((s, i) => seen.push([s, i.nextInMs])), { spawn })
  for (const delay of [1000, 2000, 4000, 300000]) {
    children.at(-1).emit('exit', 1, null)
    assert.equal(seen.at(-1)[1], delay)
    t.mock.timers.tick(delay - 1)
    assert.notEqual(seen.at(-1)[0], 'starting')
    t.mock.timers.tick(1)
    assert.equal(seen.at(-1)[0], 'starting')
  }
  assert.equal(children.length, 5)
  assert.equal(seen.filter(([s]) => s === 'failed').length, 1)
  const stopping = sup.stop()
  t.mock.timers.tick(10)
  await stopping
})

test('a crashing child restarts and reports restarting with nextInMs', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const { spawn, children } = fakeSpawner()
  const seen = []
  const sup = supervise(spec((s, i) => seen.push({ s, ...i })), { spawn })
  children[0].emit('exit', 1, null)
  assert.equal(sup.state(), 'restarting')
  assert.equal(seen.at(-1).nextInMs, 1000)
  t.mock.timers.tick(1000)
  assert.equal(children.length, 2)
  const stopping = sup.stop()
  t.mock.timers.tick(10)
  await stopping
})

test('stop() ends the child and does not restart', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const { spawn, children } = fakeSpawner()
  const sup = supervise(spec(), { spawn })
  await sup.stop()
  t.mock.timers.tick(600000)
  assert.equal(children.length, 1)
})

test('becomes up when the health address answers', async () => {
  const { spawn } = fakeSpawner()
  const sup = supervise({ ...spec(), healthUrl: 'http://127.0.0.1:1/h' }, { spawn, probe: async () => true })
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(sup.state(), 'up')
  await sup.stop()
})

test('a real child that is killed comes back and stop() leaves nothing', async () => {
  const seen = []
  const sup = supervise({
    name: 'real', command: process.execPath, args: ['-e', 'setInterval(()=>{},1000)'], env: {}, cwd: '.',
    onState: (s) => seen.push(s),
  })
  let pid
  try {
    await new Promise((r) => setTimeout(r, 400))
    process.kill(sup.pid(), 'SIGKILL')
    await new Promise((r) => setTimeout(r, 1700))
    assert.deepEqual(seen.slice(0, 5), ['starting', 'up', 'restarting', 'starting', 'up'])
    pid = sup.pid()
  } finally {
    await sup.stop()
  }
  assert.throws(() => process.kill(pid, 0))
})

test('freePort returns a bindable loopback port', async () => {
  const port = await freePort()
  assert.ok(port > 0)
  await new Promise((resolve, reject) => {
    const s = createServer().once('error', reject).listen(port, '127.0.0.1', () => s.close(resolve))
  })
})

test('two settings changes close together both count, and a quit during a restart leaves nothing running', async () => {
  const args = (mark) => ['-e', `/*${mark}*/setTimeout(() => {}, 60000)`]
  const spawned = []
  const sup = supervise({ name: 'x', command: process.execPath, args: args('0'), env: {}, cwd: process.cwd() }, { spawn: (command, list, options) => { spawned.push(list[1]); return spawn(command, list, options) } })
  await Promise.all([sup.restart({ args: args('A') }), sup.restart({ env: { SECOND: '1' } })])
  assert.ok(sup.pid())
  assert.match(spawned.at(-1), /A/)
  const pid = sup.pid()
  await Promise.all([sup.restart({}), sup.stop()])
  assert.equal(sup.pid(), undefined)
  assert.throws(() => process.kill(pid, 0))
})

test('a log over 5 MB is kept as one previous file when the child starts', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agentry-log-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const logFile = join(dir, 'api.log')
  writeFileSync(logFile, 'x'.repeat(5_000_001))
  writeFileSync(`${logFile}.1`, 'older')
  const { spawn, children } = fakeSpawner()
  const sup = supervise({ ...spec(), logFile }, { spawn })
  assert.equal(statSync(logFile).size, 0)
  assert.equal(statSync(`${logFile}.1`).size, 5_000_001)
  const stopping = sup.stop()
  children[0].emit('exit', 0, null)
  await stopping
})
