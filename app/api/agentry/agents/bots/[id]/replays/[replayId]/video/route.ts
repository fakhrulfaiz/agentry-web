import { agentryHeaders, agentryUrl, jsonError } from '@/server/agentry'
import { allowedPath, ID_SEGMENT } from '@/server/allowlist'
import { parseRange, sliceStream } from '@/server/byte-range'
import { authFailure, requireCredential } from '@/server/require-auth'
import { signedOut } from '@/server/upstream'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Streams one replay's mp4 (`/agents/bots/{id}/replays/{replay}/video`). The browser's `Range` goes to the API,
 * which serves byte ranges (206 with `Content-Range`); if it answers the whole file instead, the BFF slices it
 * like the artifact bytes route, so the player can always seek. A replay that is gone answers 410.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; replayId: string }> }): Promise<Response> {
  const { id, replayId } = await ctx.params
  const path = ID_SEGMENT.test(id) && ID_SEGMENT.test(replayId) ? allowedPath('GET', `/agents/bots/${id}/replays/${replayId}/video`) : null
  if (path === null) return jsonError(404, 'not_found')

  let auth: Awaited<ReturnType<typeof requireCredential>>
  try {
    auth = await requireCredential()
  } catch (error) {
    return authFailure(error)
  }

  const asked = req.headers.get('range')
  let upstream: Response
  try {
    upstream = await fetch(agentryUrl(path), {
      method: 'GET',
      headers: agentryHeaders(auth.authorization, { accept: '*/*', ...(asked ? { range: asked } : {}) }),
      signal: req.signal,
      cache: 'no-store',
    })
  } catch (error) {
    if (req.signal.aborted) throw error
    return jsonError(502, 'upstream_unavailable')
  }
  if (upstream.status === 401) {
    await upstream.body?.cancel()
    return signedOut(auth.session)
  }
  const headers = new Headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  if (!upstream.ok) {
    headers.set('content-type', upstream.headers.get('content-type') ?? 'application/json')
    return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers })
  }
  headers.set('content-type', 'video/mp4')
  headers.set('accept-ranges', 'bytes')
  for (const name of ['content-length', 'content-range']) {
    const value = upstream.headers.get(name)
    if (value) headers.set(name, value)
  }
  const length = upstream.headers.get('content-length')
  if (upstream.status === 200 && length && upstream.body !== null) {
    const size = Number(length)
    const range = parseRange(asked, size)
    if (range === 'unsatisfiable') {
      await upstream.body.cancel()
      headers.set('content-range', `bytes */${length}`)
      headers.delete('content-length')
      return new Response(null, { status: 416, headers })
    }
    if (range !== undefined) {
      headers.set('content-range', `bytes ${String(range.start)}-${String(range.end)}/${length}`)
      headers.set('content-length', String(range.end - range.start + 1))
      return new Response(sliceStream(upstream.body, range.start, range.end), { status: 206, headers })
    }
  }
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers })
}
