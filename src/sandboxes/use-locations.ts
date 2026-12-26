'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/api/client'
import type { SandboxProvider, SandboxServiceList } from '@/api/types'
import { useInDesktopApp } from '@/ui/shared/choose-folder'
import { HERE, locationsOf, NO_SANDBOX, type Location } from './services'

/** Until the lists are in: a server with sandboxes. */
const UNKNOWN: Location[] = [
  { id: HERE, name: NO_SANDBOX, provider: 'local', isDefault: false, isDown: false },
  { id: 'sandbox', name: 'Isolated sandbox', provider: 'sandbox', isDefault: true, isDown: false },
]

export interface Locations {
  locations: Location[]
  /** The API works on the person's own computer, with the programs it has. */
  isComputer: boolean
  /** A folder can be chosen: that computer, in the desktop app. */
  hasFolders: boolean
  /** `null` while loading, and with an older API. */
  services: SandboxServiceList | null
  reload(): void
}

/** Where sandboxes and bots can run in this install. */
export function useLocations(): Locations {
  const inApp = useInDesktopApp()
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
  const locations = useMemo(() => (providers === null ? UNKNOWN : locationsOf(providers, services, inApp)), [providers, services, inApp])
  const reload = useCallback(() => setRound((n) => n + 1), [])
  const isComputer = providers?.some((p) => p.name === 'host') ?? false
  return { locations, isComputer, hasFolders: isComputer && inApp, services, reload }
}
