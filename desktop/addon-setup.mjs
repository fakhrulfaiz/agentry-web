// "Install" on Plugins, Add-ons: runs an add-on in the person's Docker and connects it. Nothing runs until they press the
// button. Each is one container that only this computer reaches, with its data in Docker volumes that an update and Remove
// keep. The app makes the sign-in token; the container has it, so it is read from there and written down nowhere else.
import { randomBytes } from 'node:crypto'
import { dockerProblem, free, runDocker } from './sandbox-setup.mjs'

const LABEL = 'agentry.addon'

/** What can be installed, and the version of each this app was tried with. `key` gives what Agentry connects with; without it that is the token. */
export const ADDONS = [
  {
    id: 'tracepage', name: 'Tracepage', image: 'ghcr.io/fakhrulfaiz/tracepage:0.2.0', port: 8321, health: '/', token: 'TRACEPAGE_TOKEN',
    // It answers only to addresses it knows, and Linux has no host.docker.internal by itself (for models on this computer).
    env: (port) => ({ TRACEPAGE_ALLOWED_HOSTS: `127.0.0.1:${port},localhost:${port},host.docker.internal:${port}` }),
    args: ['--init', '--add-host', 'host.docker.internal:host-gateway', '-v', 'agentry-tracepage:/data'],
    // Agents never get the person's own token: a key of their own cannot approve a value.
    async key(ask) {
      const [collections, apps] = [await ask('GET', '/api/collections'), await ask('GET', '/api/apps')]
      return (await ask('POST', '/api/keys', { name: 'Agentry', place: 'cloud', may_add: true, collections: collections.map((one) => one.id), apps: apps.filter((one) => one.live).map((one) => one.name) })).key
    },
  },
  {
    id: 'agent-dock', name: 'Agent dock', image: 'ghcr.io/fakhrulfaiz/agent-dock:0.1.0', port: 8790, health: '/healthz', token: 'DOCK_TOKEN',
    env: () => ({}),
    args: ['--read-only', '--tmpfs', '/tmp', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '-v', 'agentry-agent-dock:/data', '-v', 'agentry-agent-dock-agents:/agents'],
  },
]

/**
 * @param {{ docker(): string | undefined, env(): Record<string, string>, call(method: string, path: string, body?: object): Promise<{ status: number, body: any }>,
 *   addons?: typeof ADDONS, log?: (line: string) => void, run?: typeof runDocker, fetch?: typeof fetch, isFree?: (port: number) => Promise<boolean>, wait?: (ms: number) => Promise<void> }} deps
 */
export function createAddonSetup({ docker, env, call, addons = ADDONS, log = console.error, run = runDocker, fetch: doFetch = fetch, isFree = free, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  /** @type {Record<string, { step: 'docker' | 'download' | 'start' | 'connect' | 'done', error?: string }>} */
  const progress = {}
  const running = new Map()
  const nameOf = (one) => `agentry-addon-${one.id}`
  const go = (args, { more = {}, timeout = 60_000 } = {}) => {
    const command = docker()
    return command ? run(command, args, { env: { ...env(), ...more }, timeout }) : Promise.resolve({ ok: false, out: '' })
  }

  /** The container that is there already: its port on this computer, image and token. */
  async function installed(one) {
    const found = await go(['inspect', '--type', 'container', nameOf(one)])
    if (!found.ok) return undefined
    try {
      const [{ Config, HostConfig }] = JSON.parse(found.out)
      if (Config.Labels?.[LABEL] !== one.id) return undefined
      return { image: Config.Image, port: Number(Object.values(HostConfig.PortBindings)[0][0].HostPort), token: Config.Env.find((line) => line.startsWith(`${one.token}=`))?.slice(one.token.length + 1) }
    } catch { return undefined }
  }

  /** The add-on of Agentry at this address. */
  const connected = async (address) => (await call('GET', '/agents/addons')).body?.data?.find((one) => one.address === address)

  async function state() {
    const list = docker() ? await Promise.all(addons.map(installed)) : []
    return {
      docker: docker() ? 'found' : 'missing',
      addons: addons.map((one, i) => ({
        id: one.id, name: one.name, ...(list[i] ? { address: `http://127.0.0.1:${list[i].port}`, ...(list[i].image === one.image ? {} : { update: true }) } : {}),
        ...(progress[one.id] ? { progress: progress[one.id] } : {}),
      })),
    }
  }

  async function install(one) {
    const at = (step) => { progress[one.id] = { step } }
    const fail = (error) => { progress[one.id] = { ...progress[one.id], error } }
    const failed = (what, { out }) => { log(`add-on ${one.id}: docker ${what} failed: ${out.trim().slice(-600)}`); fail(dockerProblem(out, one.name)) }
    at('docker')
    if (!docker()) return fail('Docker was not found on this computer.')
    if (!(await go(['version', '--format', '{{.Server.Version}}'], { timeout: 20_000 })).ok) return fail('Docker is not running. Start it and try again.')
    const before = await installed(one)
    at('download')
    if (!(await go(['image', 'inspect', '--format', '{{.Id}}', one.image])).ok) {
      const pulled = await go(['pull', '--quiet', one.image], { timeout: 30 * 60_000 })
      if (!pulled.ok) return failed('pull', pulled)
    }
    at('start')
    let port = before?.port
    if (port === undefined) for (port = one.port; port < one.port + 20 && !await isFree(port);) port += 1
    const token = before?.token ?? randomBytes(32).toString('hex')
    const values = { [one.token]: token, ...one.env(port) }
    // Another version takes the place of the old one, with the same data. The new image is here by now.
    if (before) await go(['rm', '-f', nameOf(one)])
    // `-e NAME` alone takes the value from this process: the token is on no command line.
    const started = await go(['run', '-d', '--name', nameOf(one), '--label', `${LABEL}=${one.id}`, '--restart', 'unless-stopped', '--log-opt', 'max-size=10m', '--log-opt', 'max-file=5',
      '-p', `127.0.0.1:${port}:${one.port}`, ...Object.keys(values).flatMap((name) => ['-e', name]), ...one.args, one.image], { more: values, timeout: 5 * 60_000 })
    if (!started.ok) {
      // Docker keeps a container that did not start. One of somebody else with this name stays.
      if (await installed(one)) await go(['rm', '-f', nameOf(one)])
      return failed('run', started)
    }
    const address = `http://127.0.0.1:${port}`
    let healthy = false
    for (let i = 0; i < 120 && !healthy; i += 1) {
      healthy = await doFetch(`${address}${one.health}`, { signal: AbortSignal.timeout(3000) }).then((res) => res.ok, () => false)
      if (!healthy) await wait(1000)
    }
    if (!healthy) return fail(`${one.name} started but does not answer.`)
    at('connect')
    const known = await connected(address)
    if (known) await call('POST', `/agents/addons/${known.id}/check`)
    else {
      const ask = async (method, path, body) => {
        const res = await doFetch(`${address}${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000) })
        if (!res.ok) throw new Error(`${method} ${path}: ${res.status}`)
        return res.json()
      }
      const added = await call('POST', '/agents/addons', { address, key: one.key ? await one.key(ask) : token })
      if (added.status >= 400) return fail(added.body?.error?.message ?? 'Agentry could not connect to it.')
    }
    at('done')
  }

  const find = (id) => addons.find((one) => one.id === id)
  return {
    state,
    /** Installs it, or brings an installed one to this app's version; the page follows `state()`. */
    install(id) {
      const one = find(id)
      if (!one) return { error: 'unknown' }
      if (!running.has(id)) {
        running.set(id, install(one).catch((error) => {
          log(`add-on ${id}: ${error?.message ?? error}`)
          progress[id] = { ...(progress[id] ?? { step: 'docker' }), error: progress[id]?.step === 'connect' ? 'Agentry could not connect to it.' : `Docker could not start ${one.name}.` }
        }).finally(() => running.delete(id)))
      }
      return { ok: true }
    },
    /** Ends its program; what it saved stays in its Docker volumes, for a next install. */
    async remove(id) {
      const one = find(id)
      if (!one || !await installed(one)) return { ok: true }
      delete progress[id]
      const gone = await go(['rm', '-f', nameOf(one)], { timeout: 2 * 60_000 })
      return gone.ok ? { ok: true } : { error: dockerProblem(gone.out, one.name) }
    },
    /** For its sign-in page. */
    async token(id) {
      const one = find(id)
      const there = one && await installed(one)
      return there?.token ? { token: there.token } : { error: 'none' }
    },
    /** For tests: when the current run is over. */
    settled: (id) => running.get(id) ?? Promise.resolve(),
  }
}

/** The calls the page may make; anything else does nothing. */
export async function addonAction(setup, action, id) {
  if (action === 'state') return setup.state()
  if (action === 'install') return setup.install(String(id))
  if (action === 'remove') return setup.remove(String(id))
  if (action === 'token') return setup.token(String(id))
  return { error: 'unknown' }
}
