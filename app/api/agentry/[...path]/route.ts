import { agentryHeaders, agentryUrl, jsonError } from '@/server/agentry'
import { allowedPath } from '@/server/allowlist'
import { checkCsrf } from '@/server/csrf'
import { authFailure, requireCredential } from '@/server/require-auth'
import { relay, signedOut } from '@/server/upstream'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PREFIX = '/api/agentry'
const STATE_CHANGING = new Set(['POST', 'PUT', 'DELETE'])
/** Answers slower than this are named in the server's log. */
const SLOW_MS = 10_000

/** One line for a request that failed upstream or was slow: method, path and time, never a body or a query. */
function note(method: string, path: string, outcome: string | number, started: number): void {
  console.warn(`[agentry] ${method} ${path} ${outcome} after ${((Date.now() - started) / 1000).toFixed(1)} s`)
}

/**
 * Allow-listed proxy to Agentry `/v1`. Builds fresh upstream headers, so the
 * browser's cookies and authorization never reach Agentry.
 */
async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const raw = url.pathname.startsWith(`${PREFIX}/`) ? url.pathname.slice(PREFIX.length) : ''
  const path = allowedPath(req.method, raw)
  if (!path) return jsonError(404, 'not_found')

  let auth: Awaited<ReturnType<typeof requireCredential>>
  try {
    auth = await requireCredential()
  } catch (error) {
    return authFailure(error)
  }
  if (STATE_CHANGING.has(req.method) && !checkCsrf(req, auth.session)) return jsonError(403, 'forbidden')

  const extra: Record<string, string> = { accept: req.method === 'GET' && path.endsWith('/content') || path.endsWith('/logs/download') || path.endsWith('/screen.png') || path.endsWith('/stream.mjpg') ? '*/*' : 'application/json' }
  const type = req.headers.get('content-type')
  if (type) extra['content-type'] = type
  // Bodies pass through unchanged: the API adds connectors and enforces app grants itself.
  const body = req.method === 'GET' ? undefined : await req.arrayBuffer()

  const started = Date.now()
  let upstream: Response
  try {
    upstream = await fetch(agentryUrl(path, url.search), {
      method: req.method,
      headers: agentryHeaders(auth.authorization, extra),
      body: body && body.byteLength > 0 ? body : undefined,
      signal: req.signal,
      cache: 'no-store',
    })
  } catch (error) {
    if (req.signal.aborted) {
      if (Date.now() - started >= SLOW_MS) note(req.method, path, 'given up by the browser', started)
      throw error
    }
    note(req.method, path, 'no answer', started)
    return jsonError(502, 'upstream_unavailable')
  }
  if (upstream.status >= 500 || Date.now() - started >= SLOW_MS) note(req.method, path, upstream.status, started)
  if (upstream.status === 401) {
    await upstream.body?.cancel()
    return signedOut(auth.session)
  }
  return relay(upstream, path.endsWith('/content') ? { 'x-content-type-options': 'nosniff' } : {})
}

export const GET = handle
export const POST = handle
export const DELETE = handle
export const PUT = handle
export const PATCH = handle
