// Connections: This computer (Local, always there) plus hosted Agentry servers added by address and key only.
// Keys live in the secrets store (`connection:<id>`), never in connections.json and never in a child's environment.
// What this file decides:
//   - which addresses are allowed (HTTPS, loopback, or *.ts.net over http; no other plain http, no user:pass),
//   - why an add fails (a fixed list of reasons, each in plain words),
//   - which server an address is (the id from `GET /v1/agents/server`, pinned when the connection is added).
// Shaped so a one-time pairing code can slot in later: a connection already has `label`, `createdAt` and `lastOk`.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const LOCAL_ID = 'local'
export const COLORS = ['blue', 'green', 'orange', 'purple', 'pink', 'teal']
export const LOCAL_COLOR = 'gray'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const MESSAGES = {
  'invalid-url': 'Enter the server address, for example https://agentry.example.com',
  'url-credentials': 'Leave the user name and password out of the address',
  insecure: 'Use an https address (plain http works only on this computer or a Tailscale name)',
  'key-empty': 'Enter the key',
  'key-is-url': 'That is an address, not a key',
  'key-is-token': 'That looks like a sign-in token, not an Agentry key',
  dns: 'The address was not found',
  certificate: 'The server\'s certificate is not valid',
  refused: 'The server refused the connection',
  timeout: 'The server did not answer in time',
  'not-agentry': 'That address does not answer as Agentry',
  'needs-update': 'That server is too old to connect (it needs updating)',
  'key-rejected': 'The key was rejected',
  'key-not-allowed': 'That key is not allowed to use this server',
  'keycloak-only': 'That server needs browser sign-in, which the app cannot do',
  'own-api': 'That is this app\'s own local server',
  duplicate: 'That server is already in the list',
  'different-server': 'This address now points to a different server',
  'server-error': 'The server answered with an error',
}
export const connectionMessage = (code) => MESSAGES[code] ?? MESSAGES['server-error']

const isLoopback = (host) => host === 'localhost' || host === '[::1]' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host)

/**
 * The server address as one base URL (no `/v1`, no trailing slash, no query).
 * @returns {{ url: string, host: string } | { error: string }}
 */
export function parseServerUrl(input) {
  if (typeof input !== 'string' || !input.trim()) return { error: 'invalid-url' }
  let text = input.trim()
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`
  let url
  try { url = new URL(text) } catch { return { error: 'invalid-url' } }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { error: 'invalid-url' }
  if (!url.hostname) return { error: 'invalid-url' }
  if (url.username || url.password) return { error: 'url-credentials' }
  const host = url.hostname.toLowerCase()
  if (url.protocol === 'http:' && !isLoopback(host) && !host.endsWith('.ts.net')) return { error: 'insecure' }
  const path = url.pathname.replace(/\/+$/, '').replace(/\/v1$/i, '')
  return { url: `${url.protocol}//${url.host}${path}`, host: url.host }
}

/** Catches an address or a token pasted into the key box. */
export function checkKeyShape(key) {
  const text = typeof key === 'string' ? key.trim() : ''
  if (!text) return { error: 'key-empty' }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return { error: 'key-is-url' }
  if (/^eyJ[\w-]+\.[\w-]+\.[\w-]*$/.test(text)) return { error: 'key-is-token' }
  return { key: text }
}

const CERT_CODES = /CERT|SSL|TLS|ERR_OSSL|SELF_SIGNED|UNABLE_TO_VERIFY|DEPTH_ZERO/i

/** A failed request, sorted into one of the reasons above. */
export function failureKind(error) {
  const code = String(error?.cause?.code ?? error?.code ?? '')
  const name = String(error?.name ?? '')
  if (name === 'TimeoutError' || name === 'AbortError' || code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'EHOSTUNREACH' || code === 'ENETUNREACH' || code === 'UND_ERR_HEADERS_TIMEOUT') return 'timeout'
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'EAI_NODATA') return 'dns'
  if (CERT_CODES.test(code)) return 'certificate'
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return 'refused'
  return 'refused'
}

const BASE_HEADERS = { accept: 'application/json', 'openai-beta': 'agents=v1' }

/**
 * Looks at an address (and a key) and says who it is, or why it cannot be used.
 * 1. `GET /v1/agents/server` without a key: Agentry? which server (id)? this app's own? needs a key at all?
 * 2. `GET /v1/agents/features` with the key: rejected (401), not allowed (403), or fine.
 * @param {{ url: string, key?: string, fetch?: typeof fetch, own?: { apiUrl?: string, serverId?: string }, timeoutMs?: number, headers?: Record<string, string> }} opts
 * @returns {Promise<{ ok: true, serverId: string, label: string, version: string, capabilities: object, features: object } | { ok: false, error: string }>}
 */
export async function probeServer({ url, key, fetch: doFetch = fetch, own = {}, timeoutMs = 5000, headers = {} }) {
  const get = (path, auth) => doFetch(`${url}/v1${path}`, {
    headers: { ...BASE_HEADERS, ...headers, ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
    redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
  })
  let res
  try { res = await get('/agents/server') } catch (error) { return { ok: false, error: failureKind(error) } }
  const body = await res.json().catch(() => null)
  if (res.status !== 200 || body?.object !== 'agentry.server' || !UUID.test(body?.data?.id ?? '')) {
    if (res.status === 404 && body?.error?.code === 'resource_not_found') return { ok: false, error: 'needs-update' }
    return { ok: false, error: 'not-agentry' }
  }
  const data = body.data
  const serverId = data.id.toLowerCase()
  if ((own.serverId && own.serverId.toLowerCase() === serverId) || (own.apiUrl && sameOrigin(own.apiUrl, url))) return { ok: false, error: 'own-api' }
  if (data.capabilities?.auth?.apiKey === false) return { ok: false, error: 'keycloak-only' }
  const described = { serverId, label: String(data.label ?? ''), version: String(data.version ?? ''), capabilities: data.capabilities ?? {} }
  if (key === undefined) return { ok: true, ...described, features: {} }
  try { res = await get('/agents/features', key) } catch (error) { return { ok: false, error: failureKind(error) } }
  if (res.status === 401) { await res.body?.cancel(); return { ok: false, error: 'key-rejected' } }
  if (res.status === 403) { await res.body?.cancel(); return { ok: false, error: 'key-not-allowed' } }
  const features = await res.json().catch(() => null)
  if (!res.ok) return { ok: false, error: res.status === 404 ? 'needs-update' : 'server-error' }
  return { ok: true, ...described, features: features?.data ?? {} }
}

function sameOrigin(a, b) {
  try { return new URL(a).origin === new URL(b).origin } catch { return false }
}

/** Server older than the app: warn. An unknown or unparsable version is never "behind". */
export function versionBehind(server, app) {
  const parse = (v) => { const m = /^(\d+)\.(\d+)/.exec(String(v ?? '')); return m ? [Number(m[1]), Number(m[2])] : null }
  const s = parse(server)
  const a = parse(app)
  if (!s || !a) return false
  return s[0] < a[0] || (s[0] === a[0] && s[1] < a[1])
}

const connectionKey = (id) => `connection:${id}`
/** One browser session partition per connection. */
export const partitionFor = (id) => `persist:conn-${id}`

/**
 * The saved list. Local is always first and cannot be removed.
 * @typedef {{ id: string, name: string, kind: 'local' | 'server', url?: string, host?: string, serverId?: string, label?: string, color: string, createdAt: string, lastOk?: string }} Connection
 * @param {{ dir: string, secrets: { get(n: string): string | undefined, set(n: string, v: string): void, delete(n: string): void }, fetch?: typeof fetch,
 *   own?: () => { apiUrl?: string, serverId?: string }, headers?: () => Record<string, string>, now?: () => Date, id?: () => string }} deps
 */
export function createConnections({ dir, secrets, fetch: doFetch = fetch, own = () => ({}), headers = () => ({}), now = () => new Date(), id = () => `c${randomBytes(6).toString('hex')}` }) {
  const file = join(dir, 'connections.json')
  const LOCAL = { id: LOCAL_ID, name: 'This computer', kind: 'local', color: LOCAL_COLOR, createdAt: new Date(0).toISOString() }
  let items = []
  let activeId = LOCAL_ID
  if (existsSync(file)) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8'))
      items = (Array.isArray(raw.items) ? raw.items : []).filter((c) => c && c.kind === 'server' && typeof c.id === 'string' && typeof c.url === 'string' && typeof c.name === 'string' && UUID.test(c.serverId ?? ''))
      if (typeof raw.active === 'string' && items.some((c) => c.id === raw.active)) activeId = raw.active
    } catch { /* unreadable: just Local */ }
  }
  const save = () => {
    mkdirSync(dir, { recursive: true })
    const partial = `${file}.${process.pid}.tmp`
    writeFileSync(partial, `${JSON.stringify({ version: 1, active: activeId, items }, null, 2)}\n`, { mode: 0o600 })
    renameSync(partial, file)
  }
  const find = (cid) => (cid === LOCAL_ID ? LOCAL : items.find((c) => c.id === cid))
  return {
    list: () => [LOCAL, ...items].map((c) => ({ ...c })),
    get: (cid) => { const c = find(cid); return c ? { ...c } : undefined },
    active: () => ({ ...find(activeId) }),
    setActive(cid) { if (!find(cid)) throw new Error('No such connection'); activeId = cid; save() },
    key: (cid) => secrets.get(connectionKey(cid)),
    /** @returns {Promise<{ connection: Connection } | { error: string }>} */
    async add({ name, url, key }) {
      const address = parseServerUrl(url)
      if ('error' in address) return address
      const shaped = checkKeyShape(key)
      if ('error' in shaped) return shaped
      const found = await probeServer({ url: address.url, key: shaped.key, fetch: doFetch, own: own(), headers: headers() })
      if (!found.ok) return { error: found.error }
      if (items.some((c) => c.serverId === found.serverId)) return { error: 'duplicate' }
      const taken = new Set(items.map((c) => c.color))
      const color = COLORS.find((c) => !taken.has(c)) ?? COLORS[items.length % COLORS.length]
      const connection = {
        id: id(), name: String(name ?? '').trim() || found.label || address.host, kind: 'server', url: address.url, host: address.host,
        serverId: found.serverId, label: found.label, color, createdAt: now().toISOString(), lastOk: now().toISOString(),
      }
      secrets.set(connectionKey(connection.id), shaped.key)
      items.push(connection)
      save()
      return { connection: { ...connection }, version: found.version, capabilities: found.capabilities }
    },
    /** A new key for a saved server (after it was rejected). The address must still be the pinned server. */
    async rekey(cid, key) {
      const c = items.find((x) => x.id === cid)
      if (!c) return { error: 'not-agentry' }
      const shaped = checkKeyShape(key)
      if ('error' in shaped) return shaped
      const found = await probeServer({ url: c.url, key: shaped.key, fetch: doFetch, own: own(), headers: headers() })
      if (!found.ok) return { error: found.error }
      if (found.serverId !== c.serverId) return { error: 'different-server' }
      secrets.set(connectionKey(c.id), shaped.key)
      c.lastOk = now().toISOString()
      save()
      return { connection: { ...c } }
    },
    /** Removes the entry and its key; the caller clears the connection's browser partition. */
    remove(cid) {
      if (cid === LOCAL_ID) return false
      const at = items.findIndex((c) => c.id === cid)
      if (at < 0) return false
      items.splice(at, 1)
      secrets.delete(connectionKey(cid))
      if (activeId === cid) activeId = LOCAL_ID
      save()
      return true
    },
    markOk(cid) { const c = items.find((x) => x.id === cid); if (c) { c.lastOk = now().toISOString(); save() } },
    /** Does the server answer, and is it still the pinned one? No key is sent (the pre-check before a switch). */
    async reach(cid, timeoutMs) {
      const c = items.find((x) => x.id === cid)
      if (!c) return { ok: false, error: 'not-agentry' }
      const found = await probeServer({ url: c.url, fetch: doFetch, own: own(), headers: headers(), timeoutMs })
      if (found.ok && found.serverId !== c.serverId) return { ok: false, error: 'different-server' }
      return found
    },
    /** Is the address still the pinned server, and does the key still work? (no secrets in the result) */
    async check(cid, { timeoutMs } = {}) {
      const c = items.find((x) => x.id === cid)
      if (!c) return { ok: false, error: 'not-agentry' }
      const found = await probeServer({ url: c.url, key: secrets.get(connectionKey(cid)), fetch: doFetch, own: own(), headers: headers(), timeoutMs })
      if (found.ok && found.serverId !== c.serverId) return { ok: false, error: 'different-server' }
      return found
    },
  }
}
