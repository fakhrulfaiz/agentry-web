import { getConfig } from '@/config/env'
import { agentryHeaders, agentryUrl, jsonError } from '@/server/agentry'
import { authFailure, requireCredential } from '@/server/require-auth'
import { signedOut } from '@/server/upstream'
import { isOwnModel } from '@/api/model-options'
import type { ModelOption } from '@/api/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const AGENTS_PAGE = 100

/**
 * Models the composer offers (ruling R4): `AGENTRY_WEB_MODELS` first (its first
 * entry is the default), then the models of the server's providers
 * (Settings → Models), then the distinct `model` of the user's saved agents
 * (`GET /v1/agents`), de-duplicated. Only chat models unless `?kinds=` names more
 * (`chat,decision`). When Agentry cannot be reached the
 * configured list is still returned; with no configured list that is a 502.
 */
export async function GET(req: Request): Promise<Response> {
  let auth: Awaited<ReturnType<typeof requireCredential>>
  try {
    auth = await requireCredential()
  } catch (error) {
    return authFailure(error)
  }

  const configured = getConfig().models
  let saved: string[] = []
  try {
    const upstream = await fetch(agentryUrl('/agents', `?limit=${AGENTS_PAGE}`), {
      headers: agentryHeaders(auth.authorization, { accept: 'application/json' }),
      signal: req.signal,
      cache: 'no-store',
    })
    if (upstream.status === 401) {
      await upstream.body?.cancel()
      return signedOut(auth.session)
    }
    if (!upstream.ok) throw new Error(`upstream ${upstream.status}`)
    const body = (await upstream.json()) as { data?: Array<{ model?: unknown; runs_on?: unknown }> }
    // The model of an agent that runs outside Agentry is that agent's own.
    saved = (body.data ?? []).flatMap((agent) => (typeof agent.model === 'string' && agent.model && typeof agent.runs_on !== 'string' ? [agent.model] : []))
  } catch (error) {
    if (req.signal.aborted) throw error
    if (configured.length === 0) return jsonError(502, 'upstream_unavailable')
  }

  // The models chosen in Settings → Models. A server without that route simply adds none.
  let provided: ModelOption[] = []
  let notChat: Record<string, string> = {}
  // A model no provider lists goes to the server's own DeepSeek route: without its key such a model cannot run.
  let unlisted: { available: boolean; reason?: string } = { available: true }
  try {
    const upstream = await fetch(agentryUrl('/agents/model-providers', ''), {
      headers: agentryHeaders(auth.authorization, { accept: 'application/json' }),
      signal: req.signal,
      cache: 'no-store',
    })
    if (upstream.ok) {
      const body = (await upstream.json()) as { data?: Array<{ models?: ModelOption[]; model_kinds?: Record<string, string> }>; default_route?: { available: boolean; reason?: string } }
      unlisted = body.default_route ?? unlisted
      provided = (body.data ?? []).flatMap((provider) => provider.models ?? [])
      notChat = Object.assign({}, ...(body.data ?? []).map((provider) => provider.model_kinds ?? {}))
    } else await upstream.body?.cancel()
  } catch (error) {
    if (req.signal.aborted) throw error
  }

  // A model is a chat model unless Settings → Models says otherwise; `?kinds=chat,decision` asks for more.
  const wanted = new Set((new URL(req.url).searchParams.get('kinds') ?? 'chat').split(',').map((kind) => kind.trim()).filter(Boolean))
  // A model a provider lists carries that provider's state (a usable listing wins); the configured and saved-agent ones are usable as far as we know.
  const state = new Map<string, ModelOption>()
  for (const option of provided) {
    const seen = state.get(option.id)
    if (seen === undefined || (!seen.available && option.available)) state.set(option.id, option)
  }
  const ids = [...new Set([...configured, ...provided.map((option) => option.id), ...saved])]
  const byId = new Map(ids.map((id) => [id, state.get(id) ?? (configured.includes(id) ? { id, available: true } : isOwnModel(id) ? { id, available: false, reason: 'Not shared by that computer now' } : { id, ...unlisted })]))
  const models = [...byId.values()].filter((model) => wanted.has(notChat[model.id] ?? 'chat'))
  return Response.json({ models }, { headers: { 'cache-control': 'no-store' } })
}
