import { createHash, timingSafeEqual } from 'node:crypto'
import { agentryHeaders, agentryUrl, jsonError } from '@/server/agentry'
import { authFailure, requireCredential } from '@/server/require-auth'
import { ID_SEGMENT } from '@/server/allowlist'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const digest = (value: string) => createHash('sha256').update(value).digest()

function screenTarget(query: URLSearchParams): string | null {
  const environment = query.get('environment') ?? ''
  if (!ID_SEGMENT.test(environment) || !environment.startsWith('env_')) return null
  return agentryUrl('/agents/screen-socket', `?environment_id=${encodeURIComponent(environment)}`)
}

function windowTarget(query: URLSearchParams): string | null {
  const [computer, window, kind] = [query.get('computer') ?? '', query.get('window') ?? '', query.get('kind') ?? '']
  if (!/^cmp_[0-9a-f]+$/.test(computer) || !/^win_[a-z0-9]+$/.test(window) || (kind !== 'live' && kind !== 'control')) return null
  return agentryUrl('/agents/computers/view-socket', `?${new URLSearchParams({ computer_id: computer, window, kind })}`)
}

/**
 * Internal only: the custom server (`server.mjs`) calls this over loopback with the per-process secret and the
 * browser's cookie, to learn where and how to open the upstream WebSocket: a desktop's screen (`environment`), or a
 * window shared from the person's own computer (`computer`, `window`, `kind`). The credential it returns
 * never reaches a browser. Without the secret it answers 404, as if it did not exist.
 */
export async function GET(req: Request): Promise<Response> {
  const secret = process.env.AGENTRY_WEB_INTERNAL_SECRET
  const given = req.headers.get('x-agentry-internal')
  if (!secret || !given || !timingSafeEqual(digest(secret), digest(given))) return jsonError(404, 'not_found')

  const query = new URL(req.url).searchParams
  const target = query.has('computer') ? windowTarget(query) : screenTarget(query)
  if (target === null) return jsonError(400, query.has('computer') ? 'invalid_window' : 'invalid_environment')

  let auth: Awaited<ReturnType<typeof requireCredential>>
  try {
    auth = await requireCredential()
  } catch (error) {
    return authFailure(error)
  }
  const headers = Object.fromEntries(agentryHeaders(auth.authorization).entries())
  return Response.json({ url: target, headers }, { headers: { 'cache-control': 'no-store' } })
}
