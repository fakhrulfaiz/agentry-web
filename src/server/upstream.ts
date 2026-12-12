import 'server-only'
import type { IronSession } from 'iron-session'
import { jsonError } from './agentry'
import type { SessionData } from './session'

/** Agentry rejected the credential: clear the session so the client lands on `/login`. */
export function signedOut(session?: IronSession<SessionData>): Response {
  session?.destroy()
  return jsonError(401, 'signed_out')
}

/**
 * Copies an upstream response's status, content type and body. Pass the browser's `accept-encoding`
 * to gzip a JSON body on the way (streams and files pass through as they are).
 */
export function relay(upstream: Response, extraHeaders: Record<string, string> = {}, acceptEncoding?: string | null): Response {
  const headers = new Headers({ 'cache-control': 'no-store', ...extraHeaders })
  const type = upstream.headers.get('content-type')
  if (type) headers.set('content-type', type)
  const disposition = upstream.headers.get('content-disposition')
  if (disposition) headers.set('content-disposition', disposition)
  let body = upstream.body
  if (body && type?.startsWith('application/json') && !disposition && upstream.status !== 206 && /\bgzip\b/.test(acceptEncoding ?? '')) {
    headers.set('content-encoding', 'gzip')
    headers.set('vary', 'accept-encoding')
    body = body.pipeThrough(new CompressionStream('gzip') as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array>)
  }
  return new Response(body, { status: upstream.status, statusText: upstream.statusText, headers })
}
