'use client'

/** Your sandboxes for the server room, reread while the tab is visible. None if this API has no sandboxes. */
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { SandboxEnvironment } from '@/api/types'

const REFRESH_MS = 10_000

export function useOfficeSandboxes() {
  const [list, setList] = useState<SandboxEnvironment[]>([])
  useEffect(() => {
    let alive = true
    const load = () => {
      if (document.visibilityState !== 'visible') return
      // Optional scenery: a failed read keeps the racks as they were.
      api.listSandboxEnvironments().then(
        (page) => { if (alive) setList(page.data.filter((env) => env.sandbox !== undefined)) },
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
  const replace = useCallback((updated: SandboxEnvironment) => {
    setList((old) => old.map((env) => (env.id === updated.id ? updated : env)))
  }, [])
  return { list, replace }
}
