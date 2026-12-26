/**
 * Parts of the UI that can be off: `bots` follows the API (or the person's choice of what to show), `chat` (chats, agents and
 * their pages) is only ever off by the person's choice of what to show; the API keeps everything either way.
 */
export type FeatureId = 'bots' | 'chat'

export interface Features {
  bots: boolean
  chat: boolean
}

/** What the desktop's setup lets a person show: both, chats and agents only, or bots only. */
export type UiScope = 'both' | 'chat' | 'bots'

/** @returns the scope an environment value names; anything else is both. */
export function parseUiScope(value: string | undefined): UiScope {
  return value === 'chat' || value === 'bots' ? value : 'both'
}

/** Hides the part of the UI a scope leaves out (the API's own list never turns `chat` off). */
export function applyUiScope(features: Features, scope: UiScope): Features {
  // Bots only cannot show bots the API has off: chats stay then.
  return { bots: features.bots && scope !== 'chat', chat: scope !== 'bots' || !features.bots }
}

/** The default: an older API, a network error or an unusable body all mean everything is on. */
export const ALL_FEATURES_ON: Features = { bots: true, chat: true }

/** Reads the `GET /agents/features` body; a feature is off only when the body says `enabled: false`. */
export function parseFeatures(body: unknown): Features {
  if (typeof body !== 'object' || body === null) return ALL_FEATURES_ON
  const data = (body as { data?: unknown }).data
  if (typeof data !== 'object' || data === null) return ALL_FEATURES_ON
  const bots = (data as { bots?: unknown }).bots
  const off = typeof bots === 'object' && bots !== null && (bots as { enabled?: unknown }).enabled === false
  return { bots: !off, chat: true }
}
