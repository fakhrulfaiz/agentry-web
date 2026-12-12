'use client'

/**
 * The owner's open problems (failed turns, stalled chats, refused runs, limit warnings). The API has no owner event
 * stream the web listens to, so this polls every 30 s while the tab is visible and again when it comes back.
 */
import { useCallback, useEffect, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { Problem } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'

export const PROBLEMS_POLL_MS = 30_000
export const PROBLEMS_CHANGED = 'agentry:problems-changed'

export interface ProblemsState {
  problems: Problem[]
  loaded: boolean
  refresh(): Promise<void>
}

export function announceProblemsChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROBLEMS_CHANGED))
}

export function useProblems(): ProblemsState {
  const [problems, setProblems] = useState<Problem[]>([])
  const [loaded, setLoaded] = useState(false)

  const refresh = useCallback(async () => {
    if (document.visibilityState !== 'visible') return
    try {
      setProblems((await api.listProblems('open')).data)
    } catch (error) {
      if (isSignedOut(error)) return goToLogin()
      // An API without problems (or a blip) leaves the list as it was; Problems is never the page's error.
    } finally {
      setLoaded(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), PROBLEMS_POLL_MS)
    const onWake = () => void refresh()
    window.addEventListener(PROBLEMS_CHANGED, onWake)
    document.addEventListener('visibilitychange', onWake)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener(PROBLEMS_CHANGED, onWake)
      document.removeEventListener('visibilitychange', onWake)
    }
  }, [refresh])

  return { problems, loaded, refresh }
}
