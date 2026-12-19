// The per-launch capability. The shell makes a random token at every start and hands it to each child as one JSON
// line on stdin (never the environment, which any process of the same user can read from /proc/<pid>/environ).
// In the child (guard.mjs installs this) every HTTP request and upgrade must carry the token in `x-agentry-launch`,
// so a process that merely finds the loopback port, such as a bot's shell, gets 403. The shell's own window gets
// the header from its Electron session below JavaScript; the web child adds it to its own calls to the local API.
import { timingSafeEqual } from 'node:crypto'

export const HEADER = 'x-agentry-launch'

/** The first line of `stream` parsed as JSON; rejects when the stream ends first or nothing arrives in time. */
export function readConfigLine(stream, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    let buffer = ''
    const timer = setTimeout(() => done(new Error('no start-up settings on stdin')), timeoutMs)
    const done = (error, value) => {
      clearTimeout(timer)
      stream.off('data', onData)
      stream.off('end', onEnd)
      stream.off('error', onEnd)
      stream.pause?.()
      if (error) reject(error)
      else resolve(value)
    }
    const onData = (chunk) => {
      buffer += chunk
      const i = buffer.indexOf('\n')
      if (i < 0) return
      try { done(null, JSON.parse(buffer.slice(0, i))) } catch (error) { done(error) }
    }
    const onEnd = () => done(new Error('stdin closed before the start-up settings'))
    stream.setEncoding?.('utf8')
    stream.on('data', onData)
    stream.on('end', onEnd)
    stream.on('error', onEnd)
    stream.resume?.()
  })
}

/** @returns {(headers: Record<string, string | string[] | undefined>) => boolean} */
export function tokenCheck(token) {
  const want = Buffer.from(String(token))
  return (headers) => {
    const got = headers[HEADER]
    if (typeof got !== 'string' || got.length !== want.length) return false
    return timingSafeEqual(Buffer.from(got), want)
  }
}

/** Makes every `http.Server` in this process refuse requests and upgrades without the token. Returns an undo function. */
export function installGate(http, token) {
  const ok = tokenCheck(token)
  const original = http.Server.prototype.emit
  http.Server.prototype.emit = function gated(event, a, b, ...rest) {
    if (event === 'request' || event === 'checkContinue' || event === 'checkExpectation') {
      if (!ok(a.headers)) {
        b.writeHead(403, { 'content-type': 'text/plain', connection: 'close' })
        b.end('Forbidden')
        return true
      }
    } else if (event === 'upgrade' || event === 'connect') {
      if (!ok(a.headers)) {
        b.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
        return true
      }
    }
    return original.call(this, event, a, b, ...rest)
  }
  return () => { http.Server.prototype.emit = original }
}

/** Adds the token to `fetch` and `http.request`/`get` calls whose origin is in `origins` (the local API, this server). */
export function attachToken({ http, target = globalThis, token, origins }) {
  const wanted = new Set(origins)
  const originalFetch = target.fetch
  target.fetch = (input, init) => {
    let origin = ''
    try { origin = new URL(typeof input === 'string' || input instanceof URL ? input : input.url).origin } catch { /* not a URL */ }
    if (!wanted.has(origin)) return originalFetch(input, init)
    const headers = new Headers(init?.headers ?? (typeof input === 'object' && 'headers' in input ? input.headers : undefined))
    headers.set(HEADER, token)
    return originalFetch(input, { ...init, headers })
  }
  const wrap = (name) => {
    const original = http[name]
    http[name] = function patched(...args) {
      const first = args[0]
      const hasUrl = typeof first === 'string' || first instanceof URL
      const optionsAt = hasUrl ? 1 : 0
      const options = typeof args[optionsAt] === 'object' && args[optionsAt] !== null ? args[optionsAt] : undefined
      let origin
      try {
        origin = hasUrl ? new URL(first).origin : `http://${options?.hostname ?? options?.host ?? 'localhost'}:${options?.port ?? 80}`
        if (hasUrl && options?.host) origin = `http://${options.hostname ?? options.host}:${options.port ?? 80}`
      } catch { origin = '' }
      if (wanted.has(origin)) {
        const next = { ...options, headers: { ...options?.headers, [HEADER]: token } }
        if (options) args[optionsAt] = next
        else args.splice(optionsAt, 0, next)
      }
      return original.apply(this, args)
    }
  }
  wrap('request')
  wrap('get')
}
