'use client'

/** The person's own computers and the windows they share, asked again every `everyMs` while the page is in view. */
import { useEffect, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { OwnComputerList } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { useCachedState } from '@/ui/page-cache'

export function useOwnComputers(everyMs: number): { list: OwnComputerList | null; failed: boolean } {
  const [list, setList] = useCachedState<OwnComputerList>('sandboxes.computers')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let over = false
    const load = () => {
      if (document.visibilityState !== 'visible') return
      void Promise.resolve().then(() => api.listOwnComputers()).then((next) => {
        if (over || !Array.isArray(next?.data)) return
        setList(next)
        setFailed(false)
      }, (error: unknown) => {
        if (isSignedOut(error)) goToLogin()
        else if (!over) setFailed(true)
      })
    }
    load()
    const timer = setInterval(load, everyMs)
    document.addEventListener('visibilitychange', load)
    return () => { over = true; clearInterval(timer); document.removeEventListener('visibilitychange', load) }
  }, [setList, everyMs])
  return { list, failed }
}
