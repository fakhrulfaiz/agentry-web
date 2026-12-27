import { agentryHeaders, agentryUrl, jsonError } from '@/server/agentry'
import { allowedPath } from '@/server/allowlist'
import { artifactContentType, artifactDisposition } from '@/server/artifact-bytes'
import { checkCsrf } from '@/server/csrf'
import { authFailure, requireCredential } from '@/server/require-auth'
import { relay, signedOut } from '@/server/upstream'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** A name with no folder in it; the API checks it again. */
const safeName = (name: string): boolean => name.length > 0 && name.length <= 255 && !name.startsWith('.') && !/[/\\\u0000-\u001f]/u.test(name)

/** One file of a project by its name, which the allow-listed proxy does not take: read it, or delete it. */
async function handle(req: Request, ctx: { params: Promise<{ id: string; name: string }> }): Promise<Response> {
  const { id, name } = await ctx.params
  const list = allowedPath('GET', `/agents/projects/${id}/files`)
  if (list === null || !safeName(name)) return jsonError(404, 'not_found')

  let auth: Awaited<ReturnType<typeof requireCredential>>
  try {
    auth = await requireCredential()
  } catch (error) {
    return authFailure(error)
  }
  if (req.method !== 'GET' && !checkCsrf(req, auth.session)) return jsonError(403, 'forbidden')

  let upstream: Response
  try {
    upstream = await fetch(agentryUrl(`${list}/${encodeURIComponent(name)}`), {
      method: req.method,
      headers: agentryHeaders(auth.authorization, { accept: '*/*' }),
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
  if (req.method !== 'GET' || !upstream.ok) return relay(upstream)
  const headers = new Headers({
    'content-type': artifactContentType(name),
    // Headers are Latin-1: the browser names a file with other letters by its address.
    'content-disposition': artifactDisposition(name.replace(/[^\u0020-\u007e]/gu, '_'), new URL(req.url).searchParams.has('download')),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  const length = upstream.headers.get('content-length')
  if (length) headers.set('content-length', length)
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers })
}

export const GET = handle
export const DELETE = handle
