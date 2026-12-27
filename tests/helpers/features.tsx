import type { ReactElement } from 'react'
import { ALL_FEATURES_ON, FeaturesProvider, type Features } from '@/ui/shell/features'

/** Wraps a rendered element in the feature context; `withFeatures({ bots: false })(<Page />)`. */
export function withFeatures(features: Partial<Features>): (ui: ReactElement) => ReactElement {
  return (ui) => <FeaturesProvider features={{ ...ALL_FEATURES_ON, ...features }}>{ui}</FeaturesProvider>
}

/** True when the test run is the "bots off" pass (`pnpm test:no-bots`): the mock API reports bots off. */
export const BOTS_OFF_RUN = process.env.MOCK_FEATURES_DISABLE === 'bots'
