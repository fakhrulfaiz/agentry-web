/** Optional parts of Agentry the API can turn off. */
export type FeatureId = 'bots'

export interface Features {
  bots: boolean
}

/** The default: an older API, a network error or an unusable body all mean everything is on. */
export const ALL_FEATURES_ON: Features = { bots: true }

/** Reads the `GET /agents/features` body; a feature is off only when the body says `enabled: false`. */
export function parseFeatures(body: unknown): Features {
  if (typeof body !== 'object' || body === null) return ALL_FEATURES_ON
  const data = (body as { data?: unknown }).data
  if (typeof data !== 'object' || data === null) return ALL_FEATURES_ON
  const bots = (data as { bots?: unknown }).bots
  const off = typeof bots === 'object' && bots !== null && (bots as { enabled?: unknown }).enabled === false
  return { bots: !off }
}
