/**
 * Calls from the shell to a saved server's API, with that server's key. The key never leaves the main process, and is
 * sent only after the address still answers as the server it was saved for.
 */
/**
 * @param {{ connections: { get(id: string): any, key(id: string): string | undefined, reach(id: string, ms?: number): Promise<{ ok: boolean, error?: string }> }, fetch?: typeof fetch, timeoutMs?: number }} deps
 */
export function createServerCall({ connections, fetch: doFetch = fetch, timeoutMs = 20_000 }) {
  /** @returns {Promise<{ status: number, body: any }>} status 0: it did not answer, or is another server now */
  return async function callServer(id, method, path, body) {
    const server = connections.get(id)
    const key = connections.key(id)
    if (server?.kind !== 'server' || key === undefined) return { status: 0, body: null }
    if (!(await connections.reach(id)).ok) return { status: 0, body: null }
    try {
      const res = await doFetch(`${server.url}/v1${path}`, {
        method, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
        headers: { authorization: `Bearer ${key}`, 'openai-beta': 'agents=v1', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return { status: res.status, body: await res.json().catch(() => null) }
    } catch {
      return { status: 0, body: null }
    }
  }
}
