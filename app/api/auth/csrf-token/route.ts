import { jsonError } from '@/server/agentry'
import { getSession } from '@/server/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * The session's CSRF token, for the service worker: it has no page to read it from. Only a request of this
 * origin's own gets it, and there is no CORS header, so no other site can read the answer.
 */
export async function GET(req: Request): Promise<Response> {
  if (req.headers.get('sec-fetch-site') !== 'same-origin') return jsonError(403, 'forbidden')
  const session = await getSession()
  if (!session.credential || !session.csrf) return jsonError(401, 'signed_out')
  return Response.json({ token: session.csrf }, { headers: { 'cache-control': 'no-store' } })
}
