'use client'

/** Tool groups and presets from the API; both stay empty on an older API, which hides the Capabilities UI. */
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { AgentPreset, ToolGroupInfo } from '@/api/types'

export function useCapabilityData(): { groups: ToolGroupInfo[]; presets: AgentPreset[]; loaded: boolean; reloadPresets(): Promise<AgentPreset[]> } {
  const [groups, setGroups] = useState<ToolGroupInfo[]>([])
  const [presets, setPresets] = useState<AgentPreset[]>([])
  const [loaded, setLoaded] = useState(false)
  const reloadPresets = useCallback(async () => {
    try {
      const list = (await api.listPresets()).data
      setPresets(list)
      return list
    } catch {
      return []
    }
  }, [])
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const g = (await api.listToolGroups()).data
        if (alive) setGroups(g)
      } catch {
        // Older API: no Capabilities block.
      }
      const list = await reloadPresets()
      if (alive) {
        setPresets(list)
        setLoaded(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [reloadPresets])
  return { groups, presets, loaded, reloadPresets }
}
