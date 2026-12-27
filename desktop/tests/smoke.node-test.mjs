// Smoke test of the unpacked desktop app (Linux, takes a few minutes). Opt-in, and skipped unless an unpacked build exists:
//   pnpm desktop:build   then   AGENTRY_DESKTOP_SMOKE=1 node --test desktop/tests/smoke.node-test.mjs
// Environment: AGENTRY_DESKTOP_APP (path to the executable, default desktop/dist/linux-unpacked/agentry),
// AGENTRY_SMOKE_IDLE_S (seconds to idle before reading memory, default 0).
// The app runs with --no-window under xvfb-run when installed, on a temporary data directory and HOME, with a minimal
// environment. It never touches the real data directory, ports 3000/3080/3090 or any real key.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const app = process.env.AGENTRY_DESKTOP_APP ?? join(here, '..', 'dist', 'linux-unpacked', 'agentry')
const skip = process.env.AGENTRY_DESKTOP_SMOKE !== '1' || !existsSync(app) || process.platform !== 'linux'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const portOpen = (port) => new Promise((resolve) => {
  const s = net.connect(port, '127.0.0.1')
  s.once('connect', () => { s.destroy(); resolve(true) })
  s.once('error', () => resolve(false))
})
const hasXvfb = () => { try { execFileSync('which', ['xvfb-run'], { stdio: 'ignore' }); return true } catch { return false } }

function processes() {
  return execFileSync('ps', ['-eo', 'pid=,ppid=,pgid=,rss=,args=']).toString().split('\n').filter(Boolean).map((l) => {
    const [pid, ppid, pgid, rss, ...args] = l.trim().split(/\s+/)
    return { pid: +pid, ppid: +ppid, pgid: +pgid, rss: +rss, args: args.join(' ') }
  })
}
const groupOf = (pgid) => processes().filter((p) => p.pgid === pgid)

async function launch(root) {
  const userData = join(root, 'userdata')
  const env = { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: root, XDG_CONFIG_HOME: join(root, 'cfg'), TMPDIR: root }
  const args = ['--no-window', '--no-sandbox', `--user-data=${userData}`]
  const cmd = hasXvfb() ? ['xvfb-run', ['-a', app, ...args]] : [app, args]
  const child = spawn(cmd[0], Array.isArray(cmd[1]) ? cmd[1] : args, { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const events = []
  const pgids = new Set()
  let ready
  const waiters = []
  let buffer = ''
  child.stdout.on('data', (d) => {
    buffer += d
    let i
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, i)
      buffer = buffer.slice(i + 1)
      const m = /^(AGENTRY_READY|AGENTRY_STATE) (.*)$/.exec(line)
      if (!m) continue
      const ev = { tag: m[1], value: JSON.parse(m[2]) }
      events.push(ev)
      for (const pid of Object.values(ev.value.pids ?? {})) if (pid) pgids.add(pid)
      if (ev.tag === 'AGENTRY_READY') ready = ev.value
      for (const w of [...waiters]) if (w.test(ev)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(ev) }
    }
  })
  let stderr = ''
  child.stderr.on('data', (d) => { stderr += d })
  child.once('exit', (code) => { for (const w of waiters.splice(0)) w.reject(new Error(`the app exited (${code}); stderr: ${stderr.slice(-800)}`)) })
  const waitFor = (test, ms) => new Promise((resolve, reject) => {
    const hit = events.find(test)
    if (hit) return resolve(hit)
    const w = { test, resolve, reject }
    waiters.push(w)
    setTimeout(() => reject(new Error(`timed out; stderr: ${stderr.slice(-500)}`)), ms)
  })
  await waitFor((e) => e.tag === 'AGENTRY_READY', 300_000)
  for (const pid of Object.values(ready.pids)) pgids.add(pid)
  return { pgids, child, events, ready, waitFor, userData, stderr: () => stderr }
}

test('the unpacked app serves, recovers and quits clean', { skip, timeout: 600_000 }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'agentry-smoke-'))
  const run = await launch(root)
  const { webUrl, apiUrl, key, pids, launchToken } = run.ready
  const bare = globalThis.fetch
  // The children answer only with the launch capability; a bare request is refused.
  const fetch = (url, init = {}) => bare(url, { ...init, headers: { 'x-agentry-launch': launchToken, ...init.headers } })
  const webPort = Number(new URL(webUrl).port)
  const apiPort = Number(new URL(apiUrl).port)
  try {
    assert.equal((await bare(`${webUrl}/login`)).status, 403)
    assert.equal((await bare(`${apiUrl}/health`)).status, 403)
    assert.equal((await fetch(`${webUrl}/login`)).status, 200)

    const wrong = await fetch(`${webUrl}/api/auth/apikey`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', origin: webUrl }, body: JSON.stringify({ key: 'agk_wrong' }) })
    assert.equal(wrong.status, 401)
    const good = await fetch(`${webUrl}/api/auth/apikey`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', origin: webUrl }, body: JSON.stringify({ key }) })
    assert.equal(good.status, 303)
    const cookie = good.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    const features = async () => fetch(`${webUrl}/api/agentry/agents/features`, { headers: { cookie } })
    const res = await features()
    assert.equal(res.status, 200)
    assert.match(JSON.stringify(await res.json()), /bots/)
    assert.equal((await fetch(`${apiUrl}/v1/agents/features`, { headers: { authorization: `Bearer ${key}` } })).status, 200)
    assert.equal((await fetch(`${apiUrl}/v1/agents/features`, { headers: { authorization: 'Bearer agk_wrong' } })).status, 401)

    // A build made with --without-office has no libreoffice-kit binary: nothing may fail at start because of it, and an
    // Office preview request gets an ordinary answer (the API stays up).
    const dshScope = join(dirname(app), 'resources', 'dsh', 'node_modules', '@deepseek-ai')
    const hasOffice = existsSync(dshScope) && readdirSync(dshScope).some((n) => /^libreoffice-kit-.+/.test(n))
    t.diagnostic(`office runtime shipped: ${hasOffice}`)
    if (!hasOffice) {
      const log = readFileSync(join(run.userData, 'logs', 'api.log'), 'utf8')
      assert.doesNotMatch(log, /libreoffice[^\n]*(error|cannot find|ENOENT)/i)
      const auth = { authorization: `Bearer ${key}` }
      const made = await fetch(`${apiUrl}/v1/agents/sessions`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ agent_id: 'agentry' }) })
      assert.equal(made.status, 200)
      const sid = (await made.json()).id
      const put = await fetch(`${apiUrl}/v1/agents/sessions/${sid}/artifacts/a.docx?base=new`, { method: 'PUT', headers: { ...auth, 'content-type': 'application/octet-stream' }, body: new Uint8Array([80, 75, 3, 4]) })
      assert.equal(put.status, 200)
      const office = await fetch(`${apiUrl}/v1/agents/sessions/${sid}/renders/pdf/a.docx`, { headers: auth })
      assert.equal(office.status, 503)
      assert.match(await office.text(), /render_unavailable/)
      assert.equal((await features()).status, 200)
    }

    // A terminal on This computer: the host's node-pty must load and run a shell (a trimmed DSH closure must keep it).
    {
      const auth = { authorization: `Bearer ${key}`, 'content-type': 'application/json' }
      const folder = join(root, 'terminal-folder') // outside the app's data folder, which the API refuses
      mkdirSync(folder, { recursive: true })
      const env = await fetch(`${apiUrl}/v1/agents/environments`, { method: 'POST', headers: auth, body: JSON.stringify({ provider: 'host', workspace_directory: folder, approved: true, name: 'smoke' }) })
      assert.equal(env.status < 300, true, `environment: ${env.status} ${await env.clone().text()}`)
      const envId = (await env.json()).id
      const term = await fetch(`${apiUrl}/v1/agents/environments/${envId}/terminals`, { method: 'POST', headers: auth, body: JSON.stringify({ cols: 80, rows: 24 }) })
      assert.equal(term.status, 200, `terminal: ${await term.clone().text()}`)
      const termId = (await term.json()).id
      const stream = await fetch(`${apiUrl}/v1/agents/environments/${envId}/terminals/${termId}/stream`, { headers: auth })
      assert.equal(stream.status, 200)
      await fetch(`${apiUrl}/v1/agents/environments/${envId}/terminals/${termId}/input`, { method: 'POST', headers: auth, body: JSON.stringify({ data: 'echo smoke-$((20+22))\n' }) })
      const reader = stream.body.getReader()
      let seen = ''
      const until = Date.now() + 30_000
      while (!/smoke-42/.test(seen) && Date.now() < until) {
        const { value, done } = await Promise.race([reader.read(), sleep(Math.max(1, until - Date.now())).then(() => ({ done: true }))])
        if (done) break
        for (const m of Buffer.from(value).toString().matchAll(/data: (\{.*\})/g)) seen += Buffer.from(JSON.parse(m[1]).data ?? '', 'base64').toString()
      }
      await reader.cancel().catch(() => {})
      assert.match(seen, /smoke-42/, 'the shell ran the command')
      await fetch(`${apiUrl}/v1/agents/environments/${envId}/terminals/${termId}`, { method: 'DELETE', headers: auth })
    }

    const idle = Number(process.env.AGENTRY_SMOKE_IDLE_S ?? 0)
    if (idle > 0) {
      await sleep(idle * 1000)
      const all = processes()
      const mine = all.filter((p) => p.pgid === run.child.pid || [pids.api, pids.web].includes(p.pgid) || p.pid === run.ready.shellPid || p.ppid === run.ready.shellPid)
      const kb = (f) => mine.filter(f).reduce((a, p) => a + p.rss, 0)
      const apiKb = kb((p) => p.pgid === pids.api), webKb = kb((p) => p.pgid === pids.web)
      const shellKb = kb((p) => p.pgid !== pids.api && p.pgid !== pids.web)
      console.log(`SMOKE_RSS_MB shell=${Math.round(shellKb / 1024)} api=${Math.round(apiKb / 1024)} web=${Math.round(webKb / 1024)}`)
    }

    // The API child is killed hard: it comes back (backoff 1 s) and the web proxy works again.
    const before = run.events.length
    process.kill(pids.api, 'SIGKILL')
    await run.waitFor((e) => e.tag === 'AGENTRY_STATE' && e.value.api === 'restarting' && run.events.indexOf(e) >= before, 30_000)
    const startedAt = Date.now()
    await run.waitFor((e) => e.tag === 'AGENTRY_STATE' && e.value.api === 'up' && run.events.indexOf(e) > before, 240_000)
    console.log(`SMOKE_API_RECOVERY_S ${((Date.now() - startedAt) / 1000).toFixed(1)}`)
    assert.equal((await features()).status, 200)

    // The web child likewise.
    const mark = run.events.length
    // Only the pid this run reported (never a search by name: other servers may be running on this machine).
    assert.ok(alive(pids.web), 'web child found')
    process.kill(pids.web, 'SIGKILL')
    await run.waitFor((e) => e.tag === 'AGENTRY_STATE' && e.value.web === 'restarting' && run.events.indexOf(e) >= mark, 30_000)
    await run.waitFor((e) => e.tag === 'AGENTRY_STATE' && e.value.web === 'up' && run.events.indexOf(e) > mark, 120_000)
    assert.equal((await features()).status, 200)
  } finally {
    // Quit: the same path as the tray's Quit.
    process.kill(run.ready.shellPid, 'SIGTERM')
    await Promise.race([new Promise((r) => run.child.once('exit', r)), sleep(30_000)])
    await sleep(1500)
    const left = processes().filter((p) => p.args.includes(root) || run.pgids.has(p.pgid))
    try { process.kill(-run.child.pid, 'SIGKILL') } catch { /* gone */ }
    rmSync(root, { recursive: true, force: true })
    t.diagnostic(`left after quit: ${left.length}`)
    assert.equal(left.length, 0, `processes left: ${left.map((p) => p.pid)}`)
    assert.equal(await portOpen(webPort), false)
    assert.equal(await portOpen(apiPort), false)
  }
})

test('a crash of the shell leaves no orphaned children', { skip, timeout: 600_000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'agentry-smoke-'))
  const run = await launch(root)
  const { pids, shellPid, apiUrl, webUrl } = run.ready
  const members = () => processes().filter((p) => run.pgids.has(p.pgid)).map((p) => p.pid)
  assert.ok(members().length >= 2)
  process.kill(shellPid, 'SIGKILL')
  const deadline = Date.now() + 15_000
  while (members().length > 0 && Date.now() < deadline) await sleep(300)
  const left = members()
  try { process.kill(-run.child.pid, 'SIGKILL') } catch { /* gone */ }
  rmSync(root, { recursive: true, force: true })
  assert.deepEqual(left, [])
  assert.equal(await portOpen(Number(new URL(apiUrl).port)), false)
  assert.equal(await portOpen(Number(new URL(webUrl).port)), false)
})
