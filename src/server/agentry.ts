import 'server-only'
import { getConfig } from '@/config/env'

/**
 * The Agentry this request is for. The desktop app's web server serves each window's place (this computer or a server); its
 * guard says which one (desktop/capability.mjs). Everywhere else it is always `AGENTRY_API_URL`.
 */
export function agentryPlace(): string {
  const places = (globalThis as { [key: symbol]: { getStore(): string | undefined } | undefined })[Symbol.for('agentry.place')]
  return places?.getStore() ?? getConfig().apiUrl
}

/** Absolute upstream URL for an Agentry `/v1` path such as `/agents/sessions`. */
export function agentryUrl(path: string, search = ''): string {
  return `${agentryPlace().replace(/\/+$/, '')}/v1${path}${search}`
}

/** Headers every upstream Agentry call carries. */
export function agentryHeaders(authorization: string, extra: Record<string, string> = {}): Headers {
  const { device } = getConfig()
  return new Headers({ ...extra, authorization, 'openai-beta': 'agents=v1', ...(device === undefined ? {} : { 'x-agentry-device': device }) })
}

export function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } })
}
