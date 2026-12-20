'use client'
/** The coding tool a chat uses as its brain (null: Agentry's own loop), remembered per chat in this browser. */
import { useCallback, useEffect, useState } from 'react'

const key = (sessionId: string): string => `agentry.brain.${sessionId}`

export function useChatBrain(sessionId: string): [string | null, (tool: string | null) => void] {
  const [tool, setTool] = useState<string | null>(null)
  // Read after mounting so the server's markup and the first client render match.
  useEffect(() => {
    try { setTool(window.localStorage.getItem(key(sessionId))) } catch { setTool(null) }
  }, [sessionId])
  const choose = useCallback((next: string | null) => {
    setTool(next)
    try { if (next === null) window.localStorage.removeItem(key(sessionId)); else window.localStorage.setItem(key(sessionId), next) } catch { /* Not remembered, still applied. */ }
  }, [sessionId])
  return [tool, choose]
}
