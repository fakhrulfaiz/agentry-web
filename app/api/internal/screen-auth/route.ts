import { createHash, timingSafeEqual } from 'node:crypto'
import { agentryHeaders, agentryUrl, jsonError } from '@/server/agentry'
import { authFailure, requireCredential } from '@/server/require-auth'
import { ID_SEGMENT } from '@/server/allowlist'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const digest = (value: string) => createHash('sha256').update(value).digest()

/**
 * Internal only: the custom server (`server.mjs`) calls this over loopback with the per-process secret and the
 * browser's cookie, to learn where and how to open the upstream screen WebSocket. The credential it returns
 * never reaches a browser. Without the secret it answers 404, as if it did not exist.
 */
export async function GET(req: Request): Promise<Response> {
  const secret = process.env.AGENTRY_WEB_INTERNAL_SECRET
  const given = req.headers.get('x-agentry-internal')
  if (!secret || !given || !timingSafeEqual(digest(secret), digest(given))) return jsonError(404, 'not_found')

  const environment = new URL(req.url).searchParams.get('environment') ?? ''
  if (!ID_SEGMENT.test(environment) || !environment.startsWith('env_')) return jsonError(400, 'invalid_environment')

  let auth: Awaited<ReturnType<typeof requireCredential>>
  try {
    auth = await requireCredential()
  } catch (error) {
    return authFailure(error)
  }
  const headers = Object.fromEntries(agentryHeaders(auth.authorization).entries())
  const url = agentryUrl('/agents/screen-socket', `?environment_id=${encodeURIComponent(environment)}`)
  return Response.json({ url, headers }, { headers: { 'cache-control': 'no-store' } })
}
