'use client'

/**
 * The feature context for the `pnpm test:no-bots` run: same API as `@/ui/shell/features`, but with no
 * provider the features are as the mock API reports them (`MOCK_FEATURES_DISABLE`), so shared UI renders without bots.
 */
import { createContext, useContext, type ReactNode } from 'react'
import { ALL_FEATURES_ON, parseFeatures, type FeatureId, type Features } from '@/features/parse'

export { ALL_FEATURES_ON, parseFeatures }
export type { FeatureId, Features }

const off = new Set((process.env.MOCK_FEATURES_DISABLE ?? '').split(',').map((x) => x.trim()).filter(Boolean))
const FeaturesContext = createContext<Features>({ bots: !off.has('bots'), chat: true })

export function FeaturesProvider({ features, children }: { features: Features; children: ReactNode }) {
  return <FeaturesContext.Provider value={features}>{children}</FeaturesContext.Provider>
}

export function useFeature(id: FeatureId): boolean {
  return useContext(FeaturesContext)[id]
}
