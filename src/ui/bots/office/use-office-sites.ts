'use client'

/**
 * Published sites for the showroom, reread while the tab is visible. `fresh` is the latest site a bot published
 * or republished since the office opened, so that bot can walk over to it.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/api/client'
import type { PublishedSite } from '@/api/types'

const REFRESH_MS = 10_000

export interface FreshSite {
  botId: string
  siteId: string
  seq: number
}

export function useOfficeSites() {
  const [list, setList] = useState<PublishedSite[]>([])
  const [fresh, setFresh] = useState<FreshSite | null>(null)
  /** When each site was last published, as first seen; null until the first read. */
  const seen = useRef<Map<string, number> | null>(null)

  useEffect(() => {
    let alive = true
    const load = () => {
      if (document.visibilityState !== 'visible') return
      // Optional scenery: a failed read keeps the displays as they were.
      api.listPublished().then(
        (page) => {
          if (!alive) return
          const sites = [...page.data].sort((a, b) => b.updated_at - a.updated_at)
          const known = seen.current
          const changed = known && sites.find((site) => site.bot_id && known.get(site.id) !== site.updated_at)
          seen.current = new Map(sites.map((site) => [site.id, site.updated_at]))
          setList(sites)
          if (changed) setFresh((last) => ({ botId: changed.bot_id!, siteId: changed.id, seq: (last?.seq ?? 0) + 1 }))
        },
        () => undefined,
      )
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  const remove = useCallback((id: string) => setList((old) => old.filter((site) => site.id !== id)), [])
  return { list, fresh, remove }
}
