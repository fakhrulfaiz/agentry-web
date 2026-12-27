// "Use E2B or Daytona": the app runs its own small copy of the Agentry sandbox service (one packed file, `resources/sandbox`)
// for sandboxes at those two only, so nobody has to run a service or Docker for them. It listens on this computer, runs only
// after the person gave a key, and is connected to the API like any other service. The key goes to it, sealed there with a
// secret of this app; the API and the page never have it.
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { baseEnv, BLANKED_NAMES, childEnv } from './env.mjs'
import { fileUrl } from './fileurl.mjs'
import { freePort } from './ports.mjs'
import { free } from './sandbox-setup.mjs'
import { supervise as realSupervise } from './supervisor.mjs'

export const HOSTED_NAME = 'E2B and Daytona'
const KINDS = new Map([['e2b', 'E2B'], ['daytona', 'Daytona']])
const hash = (key) => `sha256:${createHash('sha256').update(key).digest('hex')}`

/**
 * @param {{ file: string, runtime: string, guard: string, userData: string, call(method: string, path: string, body?: object): Promise<{ status: number, body: any }>,
 *   secrets: { get(n: string): string | undefined, set(n: string, v: string): void }, settings: () => { hostedPort?: number | null }, save(change: { hostedPort: number | null }): void,
 *   log?: (text: string) => void, supervise?: typeof realSupervise, fetch?: typeof fetch, isFree?: (port: number) => Promise<boolean>, newPort?: () => Promise<number>, startMs?: number }} deps
 */
export function createHostedSandboxes({ file, runtime, guard, userData, call, secrets, settings, save, log = console.error, supervise = realSupervise, fetch: doFetch = fetch, isFree = free, newPort = freePort, startMs = 30_000 }) {
  let child
  let port
  let last = Promise.resolve()
  const secret = (name, make) => {
    let value = secrets.get(name)
    if (!value) { value = make(); secrets.set(name, value) }
    return value
  }
  const keys = () => ({
    key: secret('hosted-key', () => `sbk_${randomBytes(24).toString('hex')}`),
    admin: secret('hosted-admin-key', () => `sbk_${randomBytes(24).toString('hex')}`),
    seal: secret('hosted-secret', () => randomBytes(32).toString('hex')),
  })
  const address = (at) => `http://127.0.0.1:${at}`

  /** Starts it, on the port it had before when that is free. */
  async function start() {
    if (child) return
    const { key, admin, seal } = keys()
    const before = settings().hostedPort
    port = before && await isFree(before) ? before : await newPort()
    const dir = join(userData, 'hosted-sandboxes')
    mkdirSync(join(dir, 'snapshots'), { recursive: true, mode: 0o700 })
    let up
    const ready = new Promise((resolve) => { up = resolve })
    child = supervise({
      name: 'sandboxes', command: runtime, cwd: dir, args: ['--import', fileUrl(guard), file],
      env: childEnv({
        ...baseEnv(process.platform), HOME: dir, ...(process.platform === 'win32' ? { USERPROFILE: dir } : {}), ELECTRON_RUN_AS_NODE: '1', AGENTRY_PARENT_PID: String(process.pid), AGENTRY_GUARD_GROUP: '1',
        AGENTRY_SANDBOX_HOSTED_ONLY: 'on', AGENTRY_SANDBOX_HOST: '127.0.0.1', AGENTRY_SANDBOX_PORT: String(port), AGENTRY_SANDBOX_DATABASE_URL: `sqlite:${join(dir, 'sandbox.db')}`,
        AGENTRY_SANDBOX_DATA_DIR: dir, AGENTRY_SANDBOX_SNAPSHOT_DIR: join(dir, 'snapshots'), AGENTRY_SANDBOX_API_KEYS: hash(key), AGENTRY_SANDBOX_ADMIN_KEYS: hash(admin), AGENTRY_SANDBOX_SECRET: seal,
        // For one person here, not one of many.
        AGENTRY_SANDBOX_MAX_PER_OWNER: '20', AGENTRY_SANDBOX_MAX_RUNNING_PER_OWNER: '5',
      }, BLANKED_NAMES),
      healthUrl: `${address(port)}/v1/limits`, healthAny: true, logFile: join(userData, 'logs', 'sandboxes.log'),
      onState: (state) => { if (state === 'up') up(true) },
    })
    const timer = setTimeout(() => up(false), startMs)
    const isUp = await ready
    clearTimeout(timer)
    if (!isUp) { await stop(); throw new Error('it did not start') }
  }
  async function stop() {
    const one = child
    child = undefined
    await one?.stop()
  }

  const admin = async (method, path, body) => {
    const res = await doFetch(`${address(port)}/v1/admin${path}`, { method, headers: { authorization: `Bearer ${keys().admin}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000) })
    return { ok: res.ok, body: await res.json().catch(() => null) }
  }
  const listed = async () => {
    const { status, body } = await call('GET', '/agents/sandbox-services')
    if (status !== 200) throw new Error(`the list of sandbox services: ${status}`)
    return body?.data ?? []
  }
  /** The API's entry for it, by the address it had. */
  const entry = async () => (settings().hostedPort ? (await listed()).find((one) => one.address === address(settings().hostedPort)) : undefined)

  async function connect({ kind, key }) {
    const name = KINDS.get(kind)
    const given = typeof key === 'string' ? key.trim() : ''
    if (!name || !given) return { error: 'Enter the key.' }
    const there = await entry()
    const was = child !== undefined
    try { await start() } catch (error) {
      log(`hosted sandboxes: ${error.message}`)
      return { error: 'It could not be started on this computer.' }
    }
    const tried = await admin('POST', '/places/test', { kind, config: {}, secrets: { api_key: given } })
    if (!tried.ok || tried.body?.ok !== true) {
      if (!was && !there) await stop()
      return { error: `${tried.body?.reason ?? tried.body?.error?.message ?? `${name} did not take the key`}.`.replace(/\.\.$/, '.') }
    }
    const place = (await admin('GET', '/places')).body?.data?.find((one) => one.kind === kind)
    const saved = place ? await admin('PUT', `/places/${place.id}`, { secrets: { api_key: given }, enabled: true }) : await admin('POST', '/places', { name, kind, config: {}, secrets: { api_key: given } })
    if (!saved.ok) return { error: saved.body?.error?.message ?? 'The key could not be saved.' }
    const connected = there
      ? await call('POST', `/agents/sandbox-services/${there.id}`, { address: address(port), key: keys().key })
      : await call('POST', '/agents/sandbox-services', { name: HOSTED_NAME, address: address(port), key: keys().key })
    if (connected.status >= 400) return { error: connected.body?.error?.message ?? 'Agentry could not connect to it.' }
    save({ hostedPort: port })
    return { ok: true }
  }

  /** At the app's start: runs it again when it was set up, and tells the API when it had to take another port. */
  async function resume() {
    if (!settings().hostedPort || !existsSync(file)) return 'none'
    const there = await entry()
    // Removed on the page since: what was made stays on this disk, for a next time.
    if (!there) { save({ hostedPort: null }); return 'none' }
    await start()
    if (address(port) !== there.address) await call('POST', `/agents/sandbox-services/${there.id}`, { address: address(port), key: keys().key })
    else await call('POST', `/agents/sandbox-services/${there.id}/check`)
    save({ hostedPort: port })
    return 'up'
  }
  /** One thing at a time. */
  const turn = (work) => { const next = last.then(work); last = next.catch(() => {}); return next }
  return {
    offered: () => existsSync(file),
    connect: (input) => turn(() => connect(input ?? {})).catch((error) => { log(`hosted sandboxes: ${error?.message ?? error}`); return { error: 'It could not be connected.' } }),
    resume: () => turn(resume),
    stop,
  }
}
