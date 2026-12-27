// Agentry Web's server: Next.js plus two WebSocket routes. The browser's noVNC connects to
// /api/agentry-ws/screen?environment=<id>, and a window shared from a person's own computer comes over
// /api/agentry-ws/window?computer=<id>&window=<id>&kind=live|control. This checks the origin and the session (through an internal Next
// route), then pipes the socket to the Agentry API. The upstream credential stays here.
//   node server.mjs [--dev] [-p <port>] [-H <host>]     (PORT env also sets the port)
// In development Next runs as the normal `next dev` on an internal loopback port and this server forwards to it
// (HTTP and WebSockets, so hot reload works): started inside a custom server, or with node directly, Next 16's
// Turbopack dev build could not find instrumentation.ts. Production runs Next inside this process.
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import next from 'next'
import { gzipJson } from './server-gzip.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const flag = (...names) => { const i = args.findIndex((a) => names.includes(a)); return i >= 0 ? args[i + 1] : undefined }
const standalone = process.env.AGENTRY_WEB_STANDALONE_SERVER === '1'
const dev = !standalone && (args.includes('--dev') || process.env.NODE_ENV === 'development')
const port = Number(flag('-p', '--port') ?? process.env.PORT ?? 3000)
const hostname = flag('-H', '--hostname') ?? (standalone ? process.env.HOSTNAME : undefined) ?? '0.0.0.0'
/** What each WebSocket route may be asked for; the internal route checks the values again. */
const WS_ROUTES = {
  '/api/agentry-ws/screen': { environment: /^env_[A-Za-z0-9_-]+$/ },
  '/api/agentry-ws/window': { computer: /^cmp_[0-9a-f]+$/, window: /^win_[a-z0-9]+$/, kind: /^(live|control)$/ },
}

if (!dev) process.env.NODE_ENV = 'production'
if (standalone) {
  // The standalone output's own server.js does this: the build's next.config, without the source file.
  process.chdir(here)
  const required = JSON.parse(readFileSync(path.join(here, '.next', 'required-server-files.json'), 'utf8'))
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(required.config)
}
// Random per process: lets this server, and only it, call the internal auth route.
const secret = randomBytes(32).toString('hex')
process.env.AGENTRY_WEB_INTERNAL_SECRET = secret

const first = (value) => (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim()

function refuse(socket, status, text) {
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
}

/** The request's own origin, the way the app reads it behind a proxy (X-Forwarded-Proto / -Host first). */
function ownOrigin(req) {
  const proto = first(req.headers['x-forwarded-proto'])?.toLowerCase()
  const scheme = proto === 'http' || proto === 'https' ? proto : req.socket.encrypted ? 'https' : 'http'
  const host = first(req.headers['x-forwarded-host']) ?? req.headers.host
  return host ? `${scheme}://${host}`.toLowerCase() : null
}

/** Asks the internal route who this is and where their screen socket lives: `{ url, headers }`, or a status. */
async function authenticate(req, query) {
  const headers = { 'x-agentry-internal': secret, cookie: req.headers.cookie ?? '' }
  const proto = first(req.headers['x-forwarded-proto'])
  if (proto) headers['x-forwarded-proto'] = proto
  try {
    const res = await fetch(`http://127.0.0.1:${innerPort ?? port}/api/internal/screen-auth?${query}`, { headers, signal: AbortSignal.timeout(10_000) })
    if (!res.ok) { await res.body?.cancel(); return { status: res.status === 401 ? 401 : res.status === 400 ? 400 : 502 } }
    return await res.json()
  } catch (error) {
    return { status: 502 }
  }
}

async function handleSocket(req, socket, head, route) {
  const origin = req.headers.origin
  if (!origin || origin.toLowerCase() !== ownOrigin(req)) return refuse(socket, 403, 'Forbidden')
  const asked = new URL(req.url, 'http://localhost').searchParams
  const query = new URLSearchParams()
  for (const [name, shape] of Object.entries(route)) {
    const value = asked.get(name) ?? ''
    if (!shape.test(value)) return refuse(socket, 400, 'Bad Request')
    query.set(name, value)
  }
  const auth = await authenticate(req, query)
  if (!auth.url) return refuse(socket, auth.status === 401 ? 401 : auth.status === 400 ? 400 : 502, auth.status === 401 ? 'Unauthorized' : 'Bad Gateway')

  const target = new URL(auth.url)
  const client = target.protocol === 'https:' ? https : http
  const headers = { ...auth.headers, connection: 'Upgrade', upgrade: 'websocket' }
  for (const name of ['sec-websocket-key', 'sec-websocket-version', 'sec-websocket-protocol']) {
    if (req.headers[name]) headers[name] = req.headers[name]
  }
  const upstream = client.request(target, { method: 'GET', headers })
  const close = () => { socket.destroy(); upstream.destroy() }
  socket.on('error', close)
  upstream.on('error', () => refuse(socket, 502, 'Bad Gateway'))
  upstream.on('response', (res) => {
    // Not upgraded (a 4xx from the API): pass the status on and stop.
    res.resume()
    refuse(socket, res.statusCode ?? 502, res.statusMessage || 'Error')
  })
  upstream.on('upgrade', (res, upstreamSocket, upstreamHead) => {
    const lines = [`HTTP/1.1 101 Switching Protocols`]
    for (let i = 0; i < res.rawHeaders.length; i += 2) {
      if (res.rawHeaders[i].toLowerCase() === 'sec-websocket-extensions') continue
      lines.push(`${res.rawHeaders[i]}: ${res.rawHeaders[i + 1]}`)
    }
    socket.write(`${lines.join('\r\n')}\r\n\r\n`)
    if (upstreamHead.length) socket.write(upstreamHead)
    if (head.length) upstreamSocket.write(head)
    upstreamSocket.pipe(socket)
    socket.pipe(upstreamSocket)
    upstreamSocket.on('error', close)
    upstreamSocket.on('close', () => socket.destroy())
    socket.on('close', () => upstreamSocket.destroy())
  })
  upstream.end()
}

/** A free loopback port for the inner `next dev`. */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => { const { port: p } = probe.address(); probe.close(() => resolve(p)) })
  })
}

let innerPort
let handle
let upgrade
if (dev) {
  innerPort = await freePort()
  // Through pnpm's launcher, as `pnpm exec next dev` does: run straight with node, Turbopack's dev build
  // could not find instrumentation.ts (the launcher sets NODE_PATH and pnpm's own variables).
  const bin = path.join(here, 'node_modules', '.bin', 'next')
  const child = spawn(bin, ['dev', '-p', String(innerPort), '-H', '127.0.0.1'], { cwd: here, env: process.env, stdio: 'inherit' })
  const stop = () => { if (child.exitCode === null) child.kill('SIGTERM') }
  child.on('exit', (code) => process.exit(code ?? 1))
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { stop(); process.exit(0) })
  process.on('exit', stop)
  handle = (req, res) => {
    const out = http.request({ host: '127.0.0.1', port: innerPort, method: req.method, path: req.url, headers: req.headers }, (up) => {
      res.writeHead(up.statusCode ?? 502, up.rawHeaders)
      up.pipe(res)
    })
    out.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' }); res.end('Next is starting or not answering.') })
    req.pipe(out)
  }
  // Hot reload and any other WebSocket: replay the request to next dev, then pipe raw bytes.
  upgrade = (req, socket, head) => {
    const inner = net.connect(innerPort, '127.0.0.1', () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`]
      for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`)
      inner.write(`${lines.join('\r\n')}\r\n\r\n`)
      if (head.length) inner.write(head)
      inner.pipe(socket)
      socket.pipe(inner)
    })
    inner.on('error', () => socket.destroy())
    socket.on('error', () => inner.destroy())
    socket.on('close', () => inner.destroy())
  }
} else {
  const app = next({ dev, hostname, port })
  handle = app.getRequestHandler()
  await app.prepare()
  upgrade = app.getUpgradeHandler()
}

const server = http.createServer((req, res) => {
  gzipJson(req, res)
  handle(req, res)
})
server.on('upgrade', (req, socket, head) => {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
  const route = Object.hasOwn(WS_ROUTES, pathname) ? WS_ROUTES[pathname] : undefined
  if (route) { handleSocket(req, socket, head, route).catch(() => refuse(socket, 500, 'Error')); return }
  upgrade(req, socket, head)
})
server.listen(port, hostname, () => console.log(`Agentry Web on http://${hostname}:${port} (${dev ? `development, next dev on 127.0.0.1:${innerPort}` : 'production'})`))
