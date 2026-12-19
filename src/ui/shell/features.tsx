'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { ALL_FEATURES_ON, type FeatureId, type Features } from '@/features/parse'

export { ALL_FEATURES_ON, parseFeatures } from '@/features/parse'
export type { FeatureId, Features } from '@/features/parse'

const FeaturesContext = createContext<Features>(ALL_FEATURES_ON)

/** Tells everything below which optional parts of Agentry the API has on; without it all are on. */
export function FeaturesProvider({ features, children }: { features: Features; children: ReactNode }) {
  return <FeaturesContext.Provider value={features}>{children}</FeaturesContext.Provider>
}

export function useFeature(id: FeatureId): boolean {
  return useContext(FeaturesContext)[id]
}
