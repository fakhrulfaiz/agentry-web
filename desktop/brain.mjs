// The setup page's Brain step: which agents this computer has, and saving the one chosen as the default brain. Both go to
// the local API with the app's own key (the page itself gets neither the key nor the address).

/** @returns {Promise<Array<{ id: string, name: string, available: boolean, reason?: string, install?: string, models?: Array<{ id: string, label: string }> }>>} empty when the API does not answer */
export async function listBrains({ apiUrl, headers, doFetch = fetch }, { refresh = false } = {}) {
  try {
    const res = await doFetch(`${apiUrl}/v1/agents/harnesses${refresh ? '?refresh=1' : ''}`, { headers, signal: AbortSignal.timeout(20_000) })
    if (!res.ok) return []
    const body = await res.json()
    return (Array.isArray(body?.data) ? body.data : [])
      .filter((entry) => entry?.kind === 'coding' && typeof entry.id === 'string')
      .map((entry) => ({
        id: String(entry.id).replace(/^coding:/u, ''),
        name: String(entry.name ?? entry.id),
        available: entry.available === true,
        ...(typeof entry.reason === 'string' ? { reason: entry.reason } : {}),
        ...(typeof entry.install?.command === 'string' ? { install: entry.install.command } : {}),
      }))
  } catch {
    return []
  }
}

/**
 * @param {{ tool: string, model?: string | null } | null} brain null: Agentry's own loop
 * @returns {Promise<{ ok: true } | { error: string }>}
 */
export async function saveBrain({ apiUrl, headers, doFetch = fetch }, brain) {
  const body = brain === null ? null : typeof brain?.tool === 'string' && brain.tool.trim() ? { tool: brain.tool } : undefined
  if (body === undefined) return { error: 'bad' }
  try {
    const res = await doFetch(`${apiUrl}/v1/agents/coding-tools`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ default_brain: body }), signal: AbortSignal.timeout(20_000) })
    return res.ok ? { ok: true } : { error: 'failed' }
  } catch {
    return { error: 'failed' }
  }
}
