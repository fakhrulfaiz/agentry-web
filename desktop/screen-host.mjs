// This computer's screen for bots and agents: cua-driver (MIT, Cua AI) runs as one stdio MCP server owned by the shell,
// behind a loopback MCP endpoint with a per-launch token that only the API child gets (on its stdin line, as the browser's).
// The API asks the person (a first "use your screen" and the chat's approval level); this gate adds what only the shell
// can know: whether the person is at the keyboard (an action that would take their mouse, keys or front window waits until
// they have stepped away), the Stop switch in the tray, and that the screen is in use right now.
import { spawn } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'

/** Nobody touched the keyboard or mouse for this long: the person has stepped away. */
export const AWAY_SECONDS = 20

/** Calls that only read the screen or move the driver's own drawn cursor: they never wait and never count as acting. */
export const READS = new Set([
  'list_apps', 'list_windows', 'get_window_state', 'get_accessibility_tree', 'get_desktop_state', 'get_screen_size',
  'get_cursor_position', 'zoom', 'screenshot', 'check_permissions', 'start_session', 'end_session', 'get_session_state',
  'get_agent_cursor_state', 'set_agent_cursor_enabled', 'set_agent_cursor_motion', 'move_cursor',
])

/**
 * Whether a call would take the person's pointer, keys or front window. cua-driver acts in the background when it is
 * given the app (`pid`): it posts input to that app alone. Without one, or asked for the foreground, it lands on whatever
 * is in front. `launch_app` opens without taking focus.
 */
export function takesForeground(name, args) {
  const given = args && typeof args === 'object' ? args : {}
  if (READS.has(name) || name === 'launch_app') return false
  if (name === 'bring_to_front' || name === 'drag') return true
  if (given.delivery_mode === 'foreground' || given.scope === 'desktop') return true
  return !Number.isSafeInteger(given.pid)
}

/**
 * The gate's rules, apart from the process and the network. `idleSeconds()` is the system's time since the last input,
 * or null when it cannot tell (then nothing waits). The bot's own foreground input reads as a touch too, so a touch that
 * came no later than the end of its last foreground action is not counted as the person's.
 */
export function createScreenGate({ idleSeconds = () => null, now = Date.now } = {}) {
  let ownUntil = -Infinity
  let stopped = false
  return {
    stop(on) { stopped = on === true },
    get stopped() { return stopped },
    /** Why the call may not run now, or null. */
    refusal(name, args) {
      if (READS.has(name)) return null
      if (stopped) return 'The person stopped bots from using this screen (Agentry tray menu). Do not try again in this task; tell them what is left.'
      if (!takesForeground(name, args)) return null
      const idle = idleSeconds()
      if (typeof idle !== 'number' || !Number.isFinite(idle) || idle >= AWAY_SECONDS) return null
      if (now() - (idle + 1) * 1000 <= ownUntil) return null
      return `The person is using this computer, so ${name} did not run: it would take their mouse, keyboard or front window. Act in the background instead (give the app's pid and window_id from launch_app or list_windows, and an element from get_window_state). If it can only be done in front, wait until nobody has touched the computer for ${AWAY_SECONDS} seconds and try again.`
    },
    acted(name, args) { if (takesForeground(name, args)) ownUntil = now() },
  }
}

/** One long-lived `cua-driver mcp`: this gate makes the MCP handshake once and forwards calls under its own ids. */
function createDriver({ binary, env, spawnIt = spawn, log = () => {} }) {
  let child = null
  let ready = null
  let next = 1
  const waiting = new Map()
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`)
  const request = (method, params) => new Promise((resolve, reject) => {
    const id = next++
    waiting.set(id, { resolve, reject })
    send({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) })
  })
  const start = () => {
    child = spawnIt(binary, ['mcp'], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    let buffer = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      buffer += chunk
      for (let at = buffer.indexOf('\n'); at !== -1; at = buffer.indexOf('\n')) {
        const line = buffer.slice(0, at).trim()
        buffer = buffer.slice(at + 1)
        if (!line) continue
        let message
        try { message = JSON.parse(line) } catch { continue }
        const wait = waiting.get(message.id)
        if (!wait) continue
        waiting.delete(message.id)
        if (message.error) wait.reject(Object.assign(new Error(String(message.error.message ?? 'driver error')), { rpc: message.error }))
        else wait.resolve(message.result)
      }
    })
    child.stderr.on('data', (chunk) => log(String(chunk).trim().slice(0, 300)))
    const ended = () => {
      child = null
      ready = null
      for (const wait of waiting.values()) wait.reject(new Error('The screen helper stopped.'))
      waiting.clear()
    }
    child.once('exit', ended)
    child.once('error', ended)
    return request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'agentry', version: '1' } }).then((result) => {
      send({ jsonrpc: '2.0', method: 'notifications/initialized' })
      return result
    })
  }
  return {
    /** The driver's own handshake answer (starts it when it is not running). */
    ready() { ready ??= start(); return ready },
    async call(method, params) { await this.ready(); return request(method, params) },
    close() { child?.kill(); child = null; ready = null },
  }
}

const bodyOf = (req) => new Promise((resolve) => {
  let body = ''
  req.setEncoding('utf8')
  req.on('data', (chunk) => { body += chunk; if (body.length > 1_000_000) { resolve(undefined); req.destroy() } })
  req.on('end', () => resolve(body))
  req.on('error', () => resolve(undefined))
})

/**
 * Starts the screen's endpoint on a free loopback port: `POST /mcp` with `Authorization: Bearer <token>`, one JSON-RPC
 * message or a batch. `onActivity(name)` hears each call that reached the screen.
 * @returns {Promise<{ url: string, token: string, gate: ReturnType<typeof createScreenGate>, close(): Promise<void> }>}
 */
export async function startScreenServer({ binary, env, idleSeconds, onActivity = () => {}, log = () => {}, spawnIt }) {
  const token = randomBytes(32).toString('hex')
  const want = Buffer.from(`Bearer ${token}`)
  const gate = createScreenGate({ idleSeconds })
  const driver = createDriver({ binary, env, log, ...(spawnIt ? { spawnIt } : {}) })
  const answer = async (message) => {
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return undefined
    const reply = (result) => ({ jsonrpc: '2.0', id: message.id, result })
    if (message.id === undefined) return undefined
    try {
      if (message.method === 'initialize') return reply(await driver.ready())
      if (message.method === 'ping') return reply({})
      if (message.method === 'tools/call') {
        const name = String(message.params?.name ?? '')
        const args = message.params?.arguments
        const refused = gate.refusal(name, args)
        if (refused) return reply({ content: [{ type: 'text', text: refused }], isError: true })
        const result = await driver.call('tools/call', message.params)
        gate.acted(name, args)
        if (!READS.has(name)) onActivity(name)
        return reply(result)
      }
      return reply(await driver.call(message.method, message.params))
    } catch (error) {
      return { jsonrpc: '2.0', id: message.id, error: error.rpc ?? { code: -32000, message: String(error.message ?? 'The screen helper did not answer.') } }
    }
  }
  const server = createServer((req, res) => {
    void (async () => {
      const given = Buffer.from(String(req.headers.authorization ?? ''))
      if (given.length !== want.length || !timingSafeEqual(given, want)) return res.writeHead(401).end()
      if ((req.url ?? '').split('?')[0] !== '/mcp') return res.writeHead(404).end()
      if (req.method === 'DELETE') return res.writeHead(200).end()
      if (req.method !== 'POST') return res.writeHead(405, { allow: 'POST, DELETE' }).end()
      const body = await bodyOf(req)
      if (body === undefined) return res.destroy()
      let parsed
      try { parsed = JSON.parse(body) } catch { return res.writeHead(400).end() }
      const batch = Array.isArray(parsed) ? parsed : [parsed]
      const replies = (await Promise.all(batch.map(answer))).filter((r) => r !== undefined)
      if (replies.length === 0) return res.writeHead(202).end()
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(Array.isArray(parsed) ? replies : replies[0]))
    })().catch(() => { if (!res.headersSent) res.writeHead(400); res.end() })
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const { port } = server.address()
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    token,
    gate,
    close: () => new Promise((resolve) => { driver.close(); server.close(() => resolve()); server.closeAllConnections?.() }),
  }
}

/** The driver's environment: the person's session essentials only (`agentEnv`), and no telemetry. */
export function driverEnv(base, system = process.env) {
  return { ...base, ...(system.XDG_SESSION_TYPE ? { XDG_SESSION_TYPE: system.XDG_SESSION_TYPE } : {}), CUA_DRIVER_RS_TELEMETRY_ENABLED: '0' }
}
