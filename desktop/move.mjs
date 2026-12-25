// Moves this computer's bots to a server: this app carries the records from its own API to the server's, in numbered parts.
// One rule above all: the bots here go on only when the server's copy was never started, or said that it rests. No Electron
// import here.
import { randomBytes } from 'node:crypto'

const PATH = '/v1/agents/moves'
/** Below the limit of common proxies (1 MB). */
const PART = 900 * 1024
const TRIES = 6
const FIRST_MS = 500

/** A call that was answered with an error; `status` 0 when nothing answered. */
class Failed extends Error { constructor(message, status) { super(message); this.status = status } }

/** @param {ReadableStream<Uint8Array>} stream */
async function* parts(stream, size) {
  let held = []
  let bytes = 0
  for await (let piece of stream) {
    while (bytes + piece.byteLength >= size) {
      held.push(piece.subarray(0, size - bytes))
      yield Buffer.concat(held)
      piece = piece.subarray(size - bytes)
      held = []; bytes = 0
    }
    if (piece.byteLength > 0) { held.push(piece); bytes += piece.byteLength }
  }
  if (bytes > 0) yield Buffer.concat(held)
}

/**
 * @param {{ settings(): { move: { id: string, server: string, phase: string, at: number } | null }, save(change: object): void,
 *   home: { wake(): Promise<void> }, connections: { get(id: string): any, key(id: string): string | undefined, reach(id: string, ms: number): Promise<{ ok: boolean, error?: string }> },
 *   local(): { apiUrl: string, headers: Record<string, string> }, words(error?: string): string, fetch?: typeof fetch, partBytes?: number, firstMs?: number }} deps
 */
export function createMove({ settings, save, home, connections, local, words, fetch: doFetch = fetch, partBytes = PART, firstMs = FIRST_MS }) {
  /** @type {{ sent: number, total: number } | null} */
  let progress = null
  let summary = null
  let problem = ''
  let stopped = null

  const now = () => settings().move
  const set = (phase, more = {}) => save({ move: phase === null ? null : { ...now(), ...more, phase } })
  const nameOf = (id) => connections.get(id)?.name ?? 'The server'

  async function call(base, headers, method, path, body, { signal, raw = false } = {}) {
    let res
    try {
      res = await doFetch(`${base}${PATH}${path}`, {
        method, signal, headers: { ...headers, 'openai-beta': 'agents=v1', 'content-type': Buffer.isBuffer(body) ? 'application/x-ndjson' : 'application/json' },
        ...(body === undefined ? {} : { body: Buffer.isBuffer(body) ? body : JSON.stringify(body) }),
      })
    } catch (error) { throw new Failed(signal?.aborted ? 'Stopped.' : String(error?.message ?? error), 0) }
    if (!res.ok) throw new Failed((await res.json().catch(() => null))?.error?.message ?? `It answered ${res.status}.`, res.status)
    return raw ? res : res.json()
  }
  const here = async (method, path, body, options) => { const { apiUrl, headers } = local(); return call(apiUrl, headers, method, path, body, options) }
  const there = async (id, method, path, body, options) => {
    const c = connections.get(id)
    if (!c) throw new Failed('That server is not saved here any more.', 0)
    try { return await call(c.url, { authorization: `Bearer ${connections.key(id)}` }, method, path, body, options) } catch (error) {
      if (error.status === 0 && error.message !== 'Stopped.') throw new Failed(`${c.name} does not answer.`, 0)
      throw error
    }
  }
  /** Again when nothing answered or the server had a problem of its own; never after a refusal. */
  async function surely(work, signal) {
    for (let n = 1, wait = firstMs; ; n++, wait *= 2) {
      try { return await work() } catch (error) {
        if (signal?.aborted || n === TRIES || (error.status > 0 && error.status < 500)) throw error
        await new Promise((go) => setTimeout(go, wait))
      }
    }
  }

  /** The move ends without a switch: the server's copy goes, this computer goes on. */
  async function giveUp() {
    const move = now()
    if (!move) return
    // The copy there was never started, so nothing works twice, also when the server cannot be told now: its next move or our next start removes it.
    const gone = await there(move.server, 'DELETE', `/${move.id}`).then(() => true, (error) => error.status === 404)
    await home.wake()
    await here('DELETE', '/out')
    save({ move: gone ? null : { ...move, phase: 'leftover' } })
  }

  return {
    state: () => ({ phase: progress ? 'copying' : now()?.phase ?? 'none', server: now() ? nameOf(now().server) : '', at: now()?.at ?? 0, progress, summary, problem }),
    /** While this runs, this computer's Agentry stays awake. */
    isBusy: () => progress !== null || now()?.phase === 'ready',

    async preview(server) {
      const c = connections.get(server)
      if (!c || c.kind !== 'server') return { error: 'Choose a server first.' }
      const reached = await connections.reach(server, 5_000)
      if (!reached.ok) return { error: words(reached.error) }
      try { await there(server, 'GET', '') } catch (error) { return { error: error.status === 404 || error.status === 501 ? `Update ${c.name} to move bots there.` : error.message } }
      await home.wake()
      try { return { ok: true, server: c.name, ...await here('GET', '/out') } } catch (error) { return { error: error.message } }
    },

    /** Copies everything; both copies rest afterwards, until `start` or `cancel`. */
    async copy(server) {
      if (progress || (now() && now().phase !== 'leftover')) return { error: 'A move is under way.' }
      const id = `mv_${randomBytes(16).toString('hex')}`
      const over = stopped = new AbortController()
      progress = { sent: 0, total: 0 }
      summary = null; problem = ''
      try {
        await home.wake()
        progress.total = Math.round((await here('GET', '/out')).goes.bytes * 4 / 3)
        save({ move: { id, server, phase: 'copying', at: Date.now() } })
        const manifest = await here('POST', '/out', { id, to: nameOf(server) })
        await surely(() => there(server, 'POST', '', { ...manifest, id }), over.signal)
        const records = await here('GET', `/out/${id}/records`, undefined, { signal: over.signal, raw: true })
        let number = 0
        for await (const part of parts(records.body, partBytes)) {
          await surely(() => there(server, 'PUT', `/${id}/parts/${number}`, part, { signal: over.signal }), over.signal)
          number += 1
          progress.sent += part.byteLength
        }
        summary = (await surely(() => there(server, 'POST', `/${id}/finish`), over.signal)).summary
        set('ready')
        return { ok: true }
      } catch (error) {
        const why = over.signal.aborted ? '' : error instanceof Failed ? error.message : 'The copy broke off.'
        await giveUp().catch(() => undefined)
        problem = why
        return over.signal.aborted ? { ok: true } : { error: why }
      } finally { progress = null; stopped = null }
    },

    async cancel() {
      if (progress) { stopped?.abort(); return { ok: true } }
      if (now()?.phase !== 'ready') return { error: 'There is nothing to stop.' }
      try { await giveUp(); summary = null; return { ok: true } } catch (error) { return { error: error.message } }
    },

    /** The switch: first this computer gives up its turn for good, then the server begins. */
    async start() {
      const move = now()
      if (!move || !['ready', 'starting'].includes(move.phase)) return { error: 'There is nothing to start.' }
      try {
        if (move.phase === 'ready') {
          await home.wake()
          await here('POST', `/out/${move.id}/done`)
          set('starting')
        }
        await surely(() => there(move.server, 'POST', `/${move.id}/start`))
        set('moved', { at: Date.now() })
        return { ok: true, server: move.server }
      } catch (error) { return { error: error.message } }
    },

    /** The server's copy rests first. When it cannot be told, nothing changes: two copies would work. */
    async undo() {
      const move = now()
      if (!move || !['moved', 'starting'].includes(move.phase)) return { error: 'There is nothing to undo.' }
      try {
        await surely(() => there(move.server, 'POST', `/${move.id}/stop`)).catch((error) => { if (error.status !== 404) throw error })
        await home.wake()
        await here('DELETE', '/out')
        save({ move: null })
        return { ok: true }
      } catch (error) { return { error: error.status === 0 ? `${error.message} Undo needs it, or your bots would work twice.` : error.message } }
    },

    /** After a start of the app: a copy that was never started goes. This computer's API has gone on by itself. */
    async tidy() {
      const move = now()
      if (!move || !['copying', 'ready', 'leftover'].includes(move.phase)) return
      const gone = await there(move.server, 'DELETE', `/${move.id}`).then(() => true, (error) => error.status === 404)
      save({ move: gone || !connections.get(move.server) ? null : { ...move, phase: 'leftover' } })
    },
  }
}
