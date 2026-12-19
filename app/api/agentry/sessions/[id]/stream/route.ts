import { agentryHeaders, agentryUrl, jsonError } from '@/server/agentry'
import { ID_SEGMENT } from '@/server/allowlist'
import { authFailure, requireCredential } from '@/server/require-auth'
import { relay, signedOut } from '@/server/upstream'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * SSE passthrough of `GET /v1/agents/sessions/{id}/events?stream=true`.
 * Forwards `Last-Event-ID`; the upstream body is piped through unbuffered and
 * the upstream fetch is aborted when the browser disconnects.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params
  if (!ID_SEGMENT.test(id)) return jsonError(404, 'not_found')

  let auth: Awaited<ReturnType<typeof requireCredential>>
  try {
    auth = await requireCredential()
  } catch (error) {
    return authFailure(error)
  }

  const extra: Record<string, string> = { accept: 'text/event-stream' }
  const lastEventId = req.headers.get('last-event-id')
  if (lastEventId !== null) extra['last-event-id'] = lastEventId

  let upstream: Response
  try {
    upstream = await fetch(agentryUrl(`/agents/sessions/${id}/events`, '?stream=true'), {
      headers: agentryHeaders(auth.authorization, extra),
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
  if (!upstream.ok) return relay(upstream)

  return new Response(upstream.body && endOnError(upstream.body), {
    status: upstream.status,
    headers: {
      'content-type': 'text/event-stream',
      // no-transform keeps compression from buffering the stream.
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}

/** A stream that breaks (fetch gives up on one that is silent for 5 minutes) just ends; the client reconnects with `Last-Event-ID`. */
function endOnError(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = body.getReader()
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (done) controller.close()
        else controller.enqueue(value)
      } catch {
        controller.close()
      }
    },
    cancel: (reason) => reader.cancel(reason).catch(() => {}),
  })
}
