import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { ComputerPlaces } from './computer'

/** Until the list is in: a server with sandboxes, which is what every choice was written for. */
const UNKNOWN: ComputerPlaces = { here: false, sandboxes: true }

/** Where a bot can work in this install, from the API's sandbox providers. */
export function useComputerPlaces(): ComputerPlaces {
  const [places, setPlaces] = useState(UNKNOWN)
  useEffect(() => {
    let alive = true
    Promise.resolve().then(() => api.listSandboxProviders()).then(
      ({ data }) => { if (alive) setPlaces({ here: data.some((p) => p.name === 'host'), sandboxes: data.some((p) => p.name === 'sandbox' || p.name === 'e2b') }) },
      () => undefined,
    )
    return () => { alive = false }
  }, [])
  return places
}
