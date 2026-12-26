// What this computer shares with its home server itself: its local models (Ollama, LM Studio) and chosen folders. One
// request to the server stays open; the server's questions come on it, and each answer is a request of its own. Every
// question is checked here, against what is on now. On only for the server it was turned on for. No Electron import here.

export const PROGRAMS = {
  ollama: { name: 'Ollama', base: 'http://127.0.0.1:11434', models: ollamaModels },
  lmstudio: { name: 'LM Studio', base: 'http://127.0.0.1:1234', models: studioModels },
}
const PATH = '/v1/agents/computers/direct'
const LOOK_MS = 30_000
const QUIET_MS = 60_000 // the server says something every 20 s
const FIRST_MS = 1_000
const LONGEST_MS = 30_000
/** Below this an agent's tools and rules alone fill a model. */
const ENOUGH = 32_768

const readJson = async (doFetch, url, init = {}) => {
  const res = await doFetch(url, { ...init, signal: AbortSignal.timeout(3_000) })
  if (!res.ok) throw new Error(`answered ${res.status}`)
  return res.json()
}
async function ollamaModels(doFetch, base) {
  const { models = [] } = await readJson(doFetch, `${base}/api/tags`)
  const loaded = new Map(((await readJson(doFetch, `${base}/api/ps`).catch(() => ({}))).models ?? []).map((m) => [m.name, m.context_length]))
  const found = await Promise.all(models.slice(0, 100).map(async ({ name }) => {
    const { capabilities = ['completion'] } = await readJson(doFetch, `${base}/api/show`, { method: 'POST', body: JSON.stringify({ model: name }) }).catch(() => ({}))
    // What it holds is set in Ollama, and known only once the model is loaded.
    return capabilities.includes('completion') ? [{ id: name, context: loaded.get(name), images: capabilities.includes('vision') }] : []
  }))
  return found.flat()
}
async function studioModels(doFetch, base) {
  const { data = [] } = await readJson(doFetch, `${base}/api/v0/models`)
  return data.slice(0, 100).filter((m) => m.type !== 'embeddings').map((m) => ({ id: m.id, context: m.loaded_context_length, images: m.type === 'vlm' }))
}

/** Server-sent events of a response, one by one. */
async function* eventsOf(body, heard) {
  const decoder = new TextDecoder()
  let text = ''
  for await (const chunk of body) {
    heard()
    text += decoder.decode(chunk, { stream: true })
    for (let at = text.indexOf('\n\n'); at !== -1; at = text.indexOf('\n\n')) {
      const block = text.slice(0, at)
      text = text.slice(at + 2)
      const event = /^event: (.+)$/m.exec(block)?.[1]
      const data = /^data: (.+)$/m.exec(block)?.[1]
      if (event && data) yield { event, data: JSON.parse(data) }
    }
  }
}

/**
 * @param {{ settings(): { direct?: any }, save(change: object): void, home: { id(): string, isServer(): boolean }, headers(): Record<string, string>,
 *   connections: { get(id: string): any, key(id: string): string | undefined, reach(id: string, ms?: number): Promise<{ ok: boolean, error?: string }> },
 *   words(error?: string): string, onChange(): void, fetch?: typeof fetch, programs?: typeof PROGRAMS, lookMs?: number,
 *   pick?(taken: any[]): Promise<{ folder?: any, error?: string }>, confirm?(folder: any, change: { write?: boolean, all?: boolean }): Promise<boolean>,
 *   folder?(folder: any, action: string, args: any, signal: AbortSignal): Promise<{ status: number, body: AsyncIterable<Uint8Array> | string }> }} deps
 */
export function createShareDirect({ settings, save, home, headers, connections, words, onChange, fetch: doFetch = fetch, programs = PROGRAMS, lookMs = LOOK_MS, folder, pick, confirm = async () => true }) {
  const NOTHING = { programs: [], folders: [] }
  const mine = () => { const d = settings().direct; return home.isServer() && d?.server === home.id() ? { ...NOTHING, ...d } : NOTHING }
  const write = (change) => save({ direct: { ...mine(), ...change, server: home.id() } })
  /** The programs that run here, with their models. */
  let found = {}
  let connection
  let timer
  let state = 'off'
  let problem = ''
  /** What is being done for the server now. */
  const working = new Map()

  const sharedFolders = () => mine().folders.filter((f) => f.on)
  const wanted = () => mine().programs.length > 0 || sharedFolders().length > 0
  const offer = () => JSON.stringify({
    models: mine().programs.flatMap((program) => (found[program] ?? []).map((m) => ({ program, id: m.id, ...(m.context ? { context: m.context } : {}), ...(m.images ? { images: true } : {}) }))),
    folders: sharedFolders().map((f) => ({ id: f.id, name: f.name, write: f.write === true })),
  })
  const say = (next, why = '') => { if (next !== state || why !== problem) { state = next; problem = why; onChange() } }
  async function look() {
    const next = {}
    await Promise.all(Object.entries(programs).map(async ([id, p]) => { try { next[id] = await p.models(doFetch, p.base) } catch { /* it does not run */ } }))
    if (JSON.stringify(next) === JSON.stringify(found)) return
    found = next
    onChange()
  }

  const no = (status, message) => ({ status, body: JSON.stringify({ error: { message } }) })
  async function handle(ask, signal) {
    if (ask.do === 'model') {
      const { program, body } = ask
      if (!mine().programs.includes(program) || !Object.hasOwn(programs, program)) return no(403, 'Not shared.')
      if (!(found[program] ?? []).some((m) => m.id === body?.model)) return no(404, 'This model is not there any more.')
      const res = await doFetch(`${programs[program].base}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
      return { status: res.status, body: res.body ?? '' }
    }
    if (ask.do === 'folder' && folder) {
      const shared = sharedFolders().find((f) => f.id === ask.folder)
      return shared ? folder(shared, String(ask.action), ask.args ?? {}, signal) : no(403, 'This folder is not shared.')
    }
    return no(400, 'This version of the desktop app does not know that. Update it.')
  }

  /** One connection to the home server, made again until `close`. */
  function connect() {
    const c = connections.get(home.id())
    const over = new AbortController()
    let wait = FIRST_MS
    let told
    const send = (path, method, body, signal = over.signal) => doFetch(`${c.url}${PATH}${path}`, {
      method, body, signal, headers: { ...headers(), authorization: `Bearer ${connections.key(c.id)}`, 'content-type': 'application/json' }, ...(typeof body === 'string' ? {} : { duplex: 'half' }),
    })
    async function answer(ask) {
      const stop = new AbortController()
      working.set(ask.id, stop)
      onChange()
      const signal = AbortSignal.any([over.signal, stop.signal])
      async function* parts() {
        const bytes = (text) => new TextEncoder().encode(text)
        yield bytes(' ') // at once, so that the server knows that this computer is there
        const made = await handle(ask, signal).catch((error) => no(502, signal.aborted ? 'Stopped.' : String(error?.message ?? error)))
        yield bytes(`${JSON.stringify({ status: made.status })}\n`)
        if (typeof made.body === 'string') yield bytes(made.body)
        else for await (const part of made.body) yield part
      }
      try { await (await send(`/${ask.id}`, 'POST', ReadableStream.from(parts()), signal)).arrayBuffer() } catch { /* stopped, or the server went away */ }
      working.delete(ask.id)
      onChange()
    }
    async function once() {
      const reached = await connections.reach(c.id, 5_000)
      if (!reached.ok) throw new Error(words(reached.error))
      await look()
      const quiet = new AbortController()
      let silence
      const heard = () => { clearTimeout(silence); silence = setTimeout(() => quiet.abort(), QUIET_MS) }
      heard()
      try {
        told = offer()
        const res = await send('', 'POST', told, AbortSignal.any([over.signal, quiet.signal]))
        if (!res.ok) throw new Error(res.status === 404 ? `Update ${c.name} to share models and folders.` : (await res.json().catch(() => null))?.error?.message ?? `${c.name} answered ${res.status}.`)
        for await (const { event, data } of eventsOf(res.body, heard)) {
          if (event === 'ready') { wait = FIRST_MS; say('connected') }
          if (event === 'ask') void answer(data)
          if (event === 'stop') working.get(data.id)?.abort()
        }
      } finally { clearTimeout(silence) }
    }
    void (async () => {
      while (!over.signal.aborted) {
        let why = ''
        await once().catch((error) => { why = error?.name === 'AbortError' || error instanceof TypeError ? '' : String(error?.message ?? error) })
        if (over.signal.aborted) return
        say('connecting', why)
        await new Promise((go) => { const t = setTimeout(go, wait); over.signal.addEventListener('abort', () => { clearTimeout(t); go() }, { once: true }) })
        wait = Math.min(wait * 2, LONGEST_MS)
      }
    })()
    return {
      server: c.id,
      close: () => over.abort(),
      async tell() {
        const next = offer()
        if (state !== 'connected' || next === told) return
        told = next
        const res = await send('', 'PUT', next).catch(() => undefined)
        if (!res?.ok) told = undefined
      },
    }
  }

  function close() {
    clearInterval(timer)
    connection?.close()
    connection = undefined
    say('off')
  }
  /** At the start, and after home or a switch changed. */
  async function follow() {
    if (!wanted()) return close()
    if (connection && connection.server !== home.id()) close()
    if (connection) return connection.tell()
    say('connecting')
    connection = connect()
    clearInterval(timer)
    timer = setInterval(() => { void look().then(() => connection?.tell()) }, lookMs)
    timer.unref?.()
  }
  return {
    follow, close,
    /** For Settings; null while this computer is home. `warning`: a loaded model holds too little for an agent. */
    async state() {
      if (!home.isServer()) return null
      await look()
      return {
        server: connections.get(home.id())?.name ?? '', connected: state === 'connected', note: problem,
        programs: Object.entries(programs).filter(([id]) => found[id] || mine().programs.includes(id)).map(([id, p]) => {
          const small = (found[id] ?? []).find((m) => m.context && m.context < ENOUGH)
          return { id, name: p.name, on: mine().programs.includes(id), running: found[id] !== undefined, models: found[id]?.length ?? 0, ...(small ? { warning: `${small.id} holds only ${small.context.toLocaleString('en')} tokens. Raise the context length in ${p.name}.` } : {}) }
        }),
        folders: mine().folders.map((f) => ({ id: f.id, name: f.name, path: f.path, write: f.write === true, all: f.all === true, on: f.on === true })),
      }
    },
    tray: () => ({ shared: mine().programs.length + sharedFolders().length, busy: working.size > 0 }),
    async setProgram({ id, on } = {}) {
      if (!home.isServer() || !Object.hasOwn(programs, id)) return { error: 'Choose a server as home first.' }
      write({ programs: [...mine().programs.filter((one) => one !== id), ...(on === true ? [id] : [])] })
      await follow()
      return { ok: true }
    },
    /** `pick` shows the system's own dialog and refuses what may not be shared (share-folders.mjs). */
    async addFolder() {
      if (!home.isServer() || !pick) return { error: 'Choose a server as home first.' }
      const { folder: added, error } = await pick(mine().folders)
      if (error) return { error }
      if (added) { write({ folders: [...mine().folders, added] }); await follow() }
      return { ok: true }
    },
    /** To allow more than before, the app asks in a window of its own. */
    async setFolder({ id, remove, ...change } = {}) {
      const one = mine().folders.find((f) => f.id === id)
      if (!one) return { error: 'This folder is not in the list.' }
      const more = { ...(change.write === true && !one.write ? { write: true } : {}), ...(change.all === true && !one.all ? { all: true } : {}) }
      if (remove !== true && Object.keys(more).length > 0 && !await confirm(one, more)) return { ok: true }
      const next = Object.fromEntries(['on', 'write', 'all'].filter((name) => typeof change[name] === 'boolean').map((name) => [name, change[name]]))
      write({ folders: mine().folders.flatMap((f) => (f.id !== id ? [f] : remove === true ? [] : [{ ...f, ...next }])) })
      await follow()
      return { ok: true }
    },
    /** Ends what runs and turns everything off. */
    stop() {
      for (const one of working.values()) one.abort()
      if (home.isServer()) write({ programs: [], folders: mine().folders.map((f) => ({ ...f, on: false })) })
      return follow()
    },
  }
}
