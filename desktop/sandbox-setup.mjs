// "Set up on this computer": runs the Agentry sandbox service in the person's Docker with the compose file the app ships,
// and connects it. Nothing runs until they press the button. Docker itself is never installed. The key goes from the
// container to the Agentry API; the page never sees it.
import { execFile } from 'node:child_process'
import { createServer } from 'node:net'

/** The service version this app was tried with. */
export const SERVICE_TAG = '0.6.0'
export const SERVICE_NAME = 'Docker on this computer'
const PROJECT = 'agentry-sandbox-standalone'
const FIRST_PORT = 3090

/** Whether nothing on this computer listens on the port. */
export const free = (port) => new Promise((resolve) => {
  const server = createServer().once('error', () => resolve(false)).once('listening', () => server.close(() => resolve(true)))
  server.listen(port, '127.0.0.1')
})

/** What went wrong, in words, from what Docker printed. */
export function dockerProblem(text, what = 'the sandbox service') {
  if (/cannot connect to the docker daemon|docker daemon is not running|error during connect|dockerdesktoplinuxengine|docker\.sock/iu.test(text)) return 'Docker is not running. Start it and try again.'
  if (/getting credentials/iu.test(text)) return 'Docker could not read its saved sign-in. Sign out of Docker Desktop or sign in again, then try again.'
  if (/manifest unknown|not found|denied|failed to resolve reference|unauthorized/iu.test(text)) return `${what[0].toUpperCase()}${what.slice(1)} of this version cannot be downloaded yet.`
  if (/no space left/iu.test(text)) return 'The disk is full.'
  if (/timeout|no such host|network is unreachable|connection refused|tls/iu.test(text)) return 'The download failed. Check the internet connection and try again.'
  return `Docker could not start ${what}.`
}

/**
 * @param {{ composeFile: string, docker(): string | undefined, env(): Record<string, string>,
 *   call(method: string, path: string, body?: object): Promise<{ status: number, body: any }>, tag?: string,
 *   log?: (line: string) => void, run?: typeof runDocker, fetch?: typeof fetch, isFree?: (port: number) => Promise<boolean>, wait?: (ms: number) => Promise<void> }} deps
 */
export function createSandboxSetup({ composeFile, docker, env, call, tag = SERVICE_TAG, log = console.error, run = runDocker, fetch: doFetch = fetch, isFree = free, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  /** @type {{ step: 'docker' | 'download' | 'start' | 'connect' | 'done', error?: string } | null} */
  let progress = null
  let running = null

  const go = (args, port, timeout = 60_000) => {
    const command = docker()
    if (!command) return Promise.resolve({ ok: false, out: '', missing: true })
    return run(command, args, { env: { ...env(), AGENTRY_SANDBOX_TAG: tag, ...(port ? { AGENTRY_SANDBOX_PORT: String(port) } : {}) }, timeout })
  }
  const compose = (args, port, timeout) => go(['compose', '-p', PROJECT, '-f', composeFile, ...args], port, timeout)

  /** The port on this computer of the service that is there already, running or stopped. */
  async function port() {
    const listed = await go(['ps', '-a', '--filter', `label=com.docker.compose.project=${PROJECT}`, '--filter', 'label=com.docker.compose.service=door', '--format', '{{.ID}}'])
    const id = listed.ok ? listed.out.trim().split('\n')[0] : ''
    if (!id) return undefined
    const bound = await go(['inspect', '--format', '{{json .HostConfig.PortBindings}}', id])
    try { return Number(JSON.parse(bound.out)['8080/tcp'][0].HostPort) || undefined } catch { return undefined }
  }

  async function state() {
    const at = await port()
    return { docker: docker() ? 'found' : 'missing', ...(at === undefined ? {} : { address: `http://127.0.0.1:${at}` }), ...(progress === null ? {} : { progress }) }
  }

  async function connect(address, key) {
    const added = await call('POST', '/agents/sandbox-services', { name: SERVICE_NAME, address, key })
    if (added.status === 200) return undefined
    if (added.body?.error?.code !== 'sandbox_service_exists') return added.body?.error?.message ?? 'Agentry could not connect to it.'
    // Connected before: its key may be a new one.
    const known = (await call('GET', '/agents/sandbox-services')).body?.data?.find((one) => one.address === address)
    if (!known || known.managed) return undefined
    const updated = await call('POST', `/agents/sandbox-services/${known.id}`, { key })
    return updated.status === 200 ? undefined : updated.body?.error?.message ?? 'Agentry could not connect to it.'
  }

  async function setUp() {
    const fail = (error) => { progress = { ...progress, error } }
    const failed = (what, { out }) => { log(`sandbox setup: docker compose ${what} failed: ${out.trim().slice(-600)}`); fail(dockerProblem(out)) }
    progress = { step: 'docker' }
    if (!docker()) return fail('Docker was not found on this computer.')
    const up = await go(['version', '--format', '{{.Server.Version}}'], undefined, 20_000)
    if (!up.ok) return fail('Docker is not running. Start it and try again.')
    let at = await port()
    if (at === undefined) {
      at = FIRST_PORT
      while (at < FIRST_PORT + 20 && !await isFree(at)) at += 1
    }
    progress = { step: 'download' }
    const pulled = await compose(['pull', '--policy', 'missing', '--quiet'], at, 30 * 60_000)
    if (!pulled.ok) return failed('pull', pulled)
    progress = { step: 'start' }
    const started = await compose(['up', '-d'], at, 5 * 60_000)
    if (!started.ok) return failed('up', started)
    const address = `http://127.0.0.1:${at}`
    let healthy = false
    // The first start also downloads what goes into every sandbox.
    for (let i = 0; i < 300 && !healthy; i += 1) {
      healthy = await doFetch(`${address}/v1/health`, { signal: AbortSignal.timeout(3000) }).then((res) => res.ok, () => false)
      if (!healthy) await wait(1000)
    }
    if (!healthy) return fail('The sandbox service started but does not answer.')
    progress = { step: 'connect' }
    const shown = await compose(['exec', '-T', 'sandbox', 'tsx', 'src/show-token.ts', '--agent'], at)
    const key = shown.out.trim().split('\n').at(-1)?.trim() ?? ''
    if (!shown.ok || key === '' || /\s/u.test(key)) return fail('The sandbox service gave no key.')
    const problem = await connect(address, key).catch(() => 'Agentry could not connect to it.')
    if (problem) return fail(problem)
    progress = { step: 'done' }
  }

  return {
    state,
    /** Starts it, or updates one an older app set up; the page follows `state()`. Only one at a time. */
    start() {
      running ??= setUp().catch(() => { progress = { ...(progress ?? { step: 'docker' }), error: 'Docker could not start the sandbox service.' } }).finally(() => { running = null })
      return { ok: true }
    },
    /** For tests: when the current run is over. */
    settled: () => running ?? Promise.resolve(),
    async stop() {
      const done = await compose(['stop'], await port(), 2 * 60_000)
      progress = null
      return done.ok ? { ok: true } : { error: dockerProblem(done.out) }
    },
  }
}

/** Runs docker without a shell. Resolves with what it printed; never rejects. */
export function runDocker(command, args, { env, timeout }) {
  return new Promise((resolve) => {
    execFile(command, args, { env, timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => resolve({ ok: !error, out: error ? `${stdout}\n${stderr}` : stdout }))
  })
}

/** The calls the page may make; anything else does nothing. */
export async function setupAction(setup, action, hosted, input) {
  if (action === 'state') return { ...await setup.state(), hosted: hosted?.offered() ?? false }
  if (action === 'hosted' && hosted) return hosted.connect(input)
  if (action === 'start') return setup.start()
  if (action === 'stop') return setup.stop()
  return { error: 'unknown' }
}
