// The setup page's model step for any provider the API can talk to: the list it offers, the models a key unlocks, and saving
// the choice. All of it goes to the local API with the app's own key; the page never sees the key or the address, and the
// provider's key is not kept here (the API stores it).

const post = async ({ apiUrl, headers, doFetch = fetch }, path, body) => {
  try {
    const res = await doFetch(`${apiUrl}/v1/agents/model-providers${path}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) })
    const answer = await res.json().catch(() => ({}))
    return res.ok ? { ok: true, body: answer } : { error: typeof answer?.error?.message === 'string' ? answer.error.message : 'failed' }
  } catch {
    return { error: 'failed' }
  }
}

/** @returns {Promise<Array<{ id: string, name: string }>>} the providers that can be added; empty when the API does not answer */
export async function listProviders({ apiUrl, headers, doFetch = fetch }) {
  try {
    const res = await doFetch(`${apiUrl}/v1/agents/model-providers`, { headers, signal: AbortSignal.timeout(20_000) })
    if (!res.ok) return []
    const body = await res.json()
    return (Array.isArray(body?.available) ? body.available : []).filter((p) => typeof p?.id === 'string').map((p) => ({ id: p.id, name: String(p.name ?? p.id) }))
  } catch {
    return []
  }
}

/** @returns {Promise<{ models: string[] } | { error: string }>} the models this key can use */
export async function discoverModels(deps, id, apiKey) {
  if (typeof id !== 'string' || typeof apiKey !== 'string' || !apiKey.trim()) return { error: 'empty' }
  const answer = await post(deps, `/${encodeURIComponent(id)}/discover`, { api_key: apiKey.trim() })
  if (answer.error) return { error: answer.error }
  return { models: (Array.isArray(answer.body?.data) ? answer.body.data : []).map((m) => String(m.id)) }
}

/** @returns {Promise<{ ok: true } | { error: string }>} */
export async function saveProvider(deps, id, apiKey, models) {
  if (typeof id !== 'string' || typeof apiKey !== 'string' || !apiKey.trim() || !Array.isArray(models) || models.length === 0) return { error: 'empty' }
  const answer = await post(deps, `/${encodeURIComponent(id)}`, { api_key: apiKey.trim(), models: models.map(String) })
  return answer.error ? { error: answer.error } : { ok: true }
}
