// What the tray and the Screen view show about screen use: read from the API (`GET /v1/agents/screen`, which watches DSH's
// computer use), and the tray's Stop (`POST /v1/agents/screen`). The shell runs no screen engine of its own.

/**
 * @param {{ apiUrl: () => string | undefined, headers: () => Record<string, string>, fetch?: typeof fetch, onChange?: () => void, every?: number }} options
 */
export function createScreenState({ apiUrl, headers, fetch: send = fetch, onChange = () => {}, every = 2000 }) {
  let state = { available: false, busy: false, stopped: false }
  let timer = null

  const take = (body) => {
    const next = { available: body?.available === true, busy: body?.busy === true, stopped: body?.stopped === true }
    const changed = next.available !== state.available || next.busy !== state.busy || next.stopped !== state.stopped
    state = next
    if (changed) onChange()
  }

  const call = async (method, body) => {
    const base = apiUrl()
    if (!base) return
    const res = await send(`${base}/v1/agents/screen`, {
      method, headers: { ...headers(), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(5000),
    })
    if (res.ok) take(await res.json())
  }

  return {
    get: () => state,
    refresh: () => call('GET').catch(() => {}),
    /** The tray's Stop: refuse all screen use and end running programs, or allow it again. */
    stop: async (on) => { await call('POST', { stopped: on === true }).catch(() => {}); return state },
    start() { if (!timer) { timer = setInterval(() => { void this.refresh() }, every); timer.unref?.(); void this.refresh() } },
    close() { clearInterval(timer); timer = null },
  }
}
