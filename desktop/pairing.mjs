// The client side of "Let my other computers connect": a host's address and a one-time code become a key of this computer's
// own. The code is spent at the host's public redeem route; the key it returns is then added like any server's key.
import { hostname } from 'node:os'
import { parseServerUrl } from './connections.mjs'

const WORDS = { invalid_code: 'That code is wrong or has expired.', rate_limited: 'Too many wrong codes. Wait a minute.' }

/** @returns {Promise<{ key: string } | { error: string, message: string }>} */
export async function redeemCode({ url, code, name = hostname(), doFetch = fetch, headers = {} }) {
  const parsed = parseServerUrl(url)
  if (parsed.error) return { error: parsed.error, message: 'Enter the address the host shows.' }
  const clean = String(code ?? '').trim()
  if (!clean) return { error: 'code-empty', message: 'Enter the code.' }
  try {
    const res = await doFetch(`${parsed.url}/v1/agents/devices/redeem`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ code: clean, name }), signal: AbortSignal.timeout(10_000) })
    const body = await res.json().catch(() => ({}))
    if (res.ok && typeof body?.key === 'string') return { key: body.key }
    const reason = body?.error?.code
    if (res.status === 404) return { error: 'no-pairing', message: 'That server does not share with other computers.' }
    return { error: String(reason ?? 'failed'), message: WORDS[reason] ?? 'Could not use that code.' }
  } catch {
    return { error: 'unreachable', message: 'Could not reach that address. Check that Tailscale is connected on both computers.' }
  }
}
