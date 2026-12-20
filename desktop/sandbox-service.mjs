// The sandbox service the person connects (an address and a key), for agents that should run in a sandbox instead
// of on This computer. The address lives in settings.json; the key only in the secrets store. The API child gets both
// over its stdin line (guard.mjs puts them in that process's environment), never in the spawn environment or argv.
import { checkKeyShape, failureKind, parseServerUrl } from './connections.mjs'

export const SECRET_NAME = 'sandbox-key'

export const SANDBOX_MESSAGES = {
  'invalid-url': 'That is not a web address',
  insecure: 'Use https:// (plain http works only on this computer or a Tailscale name)',
  'url-credentials': 'Leave the user name and password out of the address',
  'key-empty': 'Enter the key',
  'key-is-url': 'That looks like an address, not a key',
  'key-is-token': 'That looks like a sign-in token, not a key',
  timeout: 'The sandbox service did not answer in time',
  dns: 'The address was not found',
  certificate: 'The certificate of the sandbox service is not trusted',
  refused: 'The sandbox service is not reachable',
  'key-rejected': 'The sandbox service rejected the key',
  'not-sandbox': 'That address is not an Agentry sandbox service',
  'server-error': 'The sandbox service answered with an error',
}
/** Who the sandboxes belong to: the local edition's one owner, the name the API uses for them. A shared key must say whose they are; a key of one owner's own ignores it. */
export const SANDBOX_OWNER = 'local'
export const sandboxMessage = (code) => SANDBOX_MESSAGES[code] ?? SANDBOX_MESSAGES['server-error']

/** @returns {{ url: string } | { error: string }} */
export function parseSandboxAddress(input) {
  const parsed = parseServerUrl(input)
  return 'error' in parsed ? { error: parsed.error } : { url: parsed.url }
}

/**
 * Asks the service who it is with the key: `GET /v1/limits` is answered only to a valid key.
 * @returns {Promise<{ ok: true } | { ok: false, error: string }>} error is a key of {@link SANDBOX_MESSAGES}
 */
export async function testSandboxService({ url, key, fetch: doFetch = fetch, timeoutMs = 5000 }) {
  let res
  try {
    res = await doFetch(`${url}/v1/limits`, { headers: { accept: 'application/json', authorization: `Bearer ${key}`, 'x-agentry-owner': SANDBOX_OWNER }, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) })
  } catch (error) {
    return { ok: false, error: failureKind(error) }
  }
  if (res.status === 401 || res.status === 403) { await res.body?.cancel(); return { ok: false, error: 'key-rejected' } }
  const body = await res.json().catch(() => null)
  if (res.status === 200 && body?.object === 'limits') return { ok: true }
  if (res.status >= 500) return { ok: false, error: 'server-error' }
  return { ok: false, error: 'not-sandbox' }
}

/**
 * @param {{ secrets: { get(n: string): string | undefined, set(n: string, v: string): void, delete(n: string): void },
 *   settings: () => { sandboxUrl?: string | null }, save: (change: { sandboxUrl: string | null }) => void, fetch?: typeof fetch }} deps
 */
export function createSandboxService({ secrets, settings, save, fetch: doFetch = fetch }) {
  const current = () => {
    const url = settings().sandboxUrl
    const key = secrets.get(SECRET_NAME)
    return url && key ? { url, key } : null
  }
  return {
    /** What the page shows: the address and whether a key is stored, never the key. */
    get() {
      const url = settings().sandboxUrl ?? null
      return { url, hasKey: secrets.get(SECRET_NAME) !== undefined }
    },
    /** What the API child is started with, or `undefined` when no service is connected. */
    launch() {
      return current() ?? undefined
    },
    async test({ url, key }) {
      const address = parseSandboxAddress(url)
      if ('error' in address) return { ok: false, error: address.error }
      const shaped = checkKeyShape(key)
      if ('error' in shaped) return { ok: false, error: shaped.error }
      return testSandboxService({ url: address.url, key: shaped.key, fetch: doFetch })
    },
    /** Saves the address and key after a successful test. */
    async connect({ url, key }) {
      const result = await this.test({ url, key })
      if (!result.ok) return result
      const address = parseSandboxAddress(url)
      secrets.set(SECRET_NAME, checkKeyShape(key).key)
      save({ sandboxUrl: address.url })
      return { ok: true, url: address.url }
    },
    disconnect() {
      secrets.delete(SECRET_NAME)
      save({ sandboxUrl: null })
      return { ok: true }
    },
    /** The state of the connection now, for the tray and the page: none, connected, or the reason it does not work. */
    async status() {
      const saved = current()
      if (!saved) return { state: 'none' }
      const result = await testSandboxService({ ...saved, fetch: doFetch })
      return result.ok ? { state: 'ok', url: saved.url } : { state: 'down', url: saved.url, error: result.error }
    },
  }
}
