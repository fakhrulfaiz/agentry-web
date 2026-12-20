import 'server-only'
import { cache } from 'react'
import { ALL_FEATURES_ON, applyUiScope, parseFeatures, parseUiScope, type Features } from '@/features/parse'
import { agentryHeaders, agentryUrl } from './agentry'
import { pageAuthorization } from './require-auth'

/** The API's feature list for this request, narrowed to what the person chose to show (`AGENTRY_WEB_UI`, set by the desktop's setup); any failure (older API, network, no usable token) means all on. */
export const loadFeatures = cache(async (): Promise<Features> => applyUiScope(await loadApiFeatures(), parseUiScope(process.env['AGENTRY_WEB_UI'])))

const loadApiFeatures = cache(async (): Promise<Features> => {
  try {
    const authorization = await pageAuthorization()
    if (!authorization) return ALL_FEATURES_ON
    const res = await fetch(agentryUrl('/agents/features'), { headers: agentryHeaders(authorization), cache: 'no-store', signal: AbortSignal.timeout(3000) })
    if (!res.ok) return ALL_FEATURES_ON
    return parseFeatures(await res.json())
  } catch {
    return ALL_FEATURES_ON
  }
})
