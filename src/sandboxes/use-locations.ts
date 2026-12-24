'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/api/client'
import type { SandboxProvider, SandboxServiceList } from '@/api/types'
import { HERE, locationsOf, type Location } from './services'

/** Until the lists are in: a server with sandboxes. */
const UNKNOWN: Location[] = [
  { id: HERE, name: 'This server', provider: 'local', isDefault: false, isDown: false },
  { id: 'sandbox', name: 'Isolated sandbox', provider: 'sandbox', isDefault: true, isDown: false },
]

export interface Locations {
  locations: Location[]
  /** This machine is the person's own computer (the desktop app). */
  isComputer: boolean
  /** `null` while loading, and with an older API. */
  services: SandboxServiceList | null
  reload(): void
}

/** Where sandboxes and bots can run in this install. */
export function useLocations(): Locations {
  const [providers, setProviders] = useState<SandboxProvider[] | null>(null)
  const [services, setServices] = useState<SandboxServiceList | null>(null)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let alive = true
    void Promise.all([
      Promise.resolve().then(() => api.listSandboxProviders()).catch(() => null),
      Promise.resolve().then(() => api.listSandboxServices()).catch(() => null),
    ]).then(([page, list]) => {
      if (!alive) return
      setServices(list?.data === undefined ? null : list)
      if (page?.data !== undefined) setProviders(page.data)
    })
    return () => { alive = false }
  }, [round])
  const locations = useMemo(() => (providers === null ? UNKNOWN : locationsOf(providers, services)), [providers, services])
  const reload = useCallback(() => setRound((n) => n + 1), [])
  return { locations, isComputer: locations.some((l) => l.provider === 'host'), services, reload }
}
