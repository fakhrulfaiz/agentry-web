/**
 * "Use my server's": This computer's own Agentry gets the sandbox service of a saved server, with a key of the person's own
 * that the server's API asks the service for. The page only names the server: no key passes through it.
 */
import { hostname } from 'node:os'

const LOOPBACK = /^(?:localhost|127(?:\.\d+){3}|\[::1\])$/i

/** Where the service may be found from here: what the server says, or the server's own computer when that is a loopback name. */
export function addressesFrom(address, serverUrl) {
  const at = new URL(address)
  if (!LOOPBACK.test(at.hostname)) return [at.origin]
  at.hostname = new URL(serverUrl).hostname
  return [at.origin]
}

/**
 * @param {{ connections: { list(): any[], get(id: string): any }, callServer: (id: string, method: string, path: string, body?: unknown) => Promise<{ status: number, body: any }>,
 *   call: (method: string, path: string, body?: unknown) => Promise<{ status: number, body: any }>, name?: string }} deps
 */
export function createServerSandbox({ connections, callServer, call, name = hostname() }) {
  const refuse = (error) => ({ error })
  return {
    servers: () => connections.list().filter((one) => one.kind === 'server').map(({ id, name: label }) => ({ id, name: label })),
    /** @returns {Promise<{ ok: true } | { error: string }>} a sentence when it did not work */
    async use(id) {
      const server = connections.get(id)
      if (server?.kind !== 'server') return refuse('That server is not saved here.')
      const made = await callServer(id, 'POST', '/agents/sandbox-services/keys', { name: `${name} (Agentry desktop)`.slice(0, 100) })
      if (made.status === 0) return refuse(`${server.name} is not answering.`)
      if (made.status === 404 && made.body?.error?.code === 'no_sandbox_service') return refuse(`${server.name} has no sandbox service.`)
      if (made.status === 404) return refuse(`${server.name} is too old for this. Update it first.`)
      if (made.status !== 201) return refuse(made.body?.error?.message ?? `${server.name} gave no key.`)
      const { id: keyId, key, address, service_id: serviceId } = made.body
      let problem = 'The sandbox service cannot be reached from this computer.'
      for (const at of addressesFrom(address, server.url)) {
        const saved = await call('POST', '/agents/sandbox-services', { name: `${server.name} sandboxes`.slice(0, 80), address: at, key }).catch(() => ({ status: 0, body: null }))
        if (saved.status === 200) return { ok: true }
        if (typeof saved.body?.error?.message === 'string') problem = `${saved.body.error.message} (${at})`
      }
      // It opens nothing here: take it back.
      await callServer(id, 'DELETE', `/agents/sandbox-services/keys/${encodeURIComponent(keyId)}?service_id=${encodeURIComponent(serviceId)}`)
      return refuse(problem)
    },
  }
}
