'use client'
/**
 * The agent a chat uses as its brain (null: Agentry's own loop). The person's choice for this chat is remembered in this
 * browser ("agentry" on purpose); a chat with no choice follows the owner's default brain.
 */
import { useCallback, useEffect, useState } from 'react'
import { codingTools } from '@/coding/tools'

const key = (sessionId: string): string => `agentry.brain.${sessionId}`
const OWN = 'agentry'

/** The owner's default brain agent (null: Agentry's own loop, or unknown). */
export function useDefaultBrainTool(): string | null {
  const [tool, setTool] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void codingTools.list().then((list) => { if (alive) setTool(list.default_brain?.tool ?? null) }, () => undefined)
    return () => { alive = false }
  }, [])
  return tool
}

export function useChatBrain(sessionId: string, fallback: string | null = null): [string | null, (tool: string | null) => void] {
  const [stored, setStored] = useState<string | null | undefined>(undefined)
  // Read after mounting so the server's markup and the first client render match.
  useEffect(() => {
    try { setStored(window.localStorage.getItem(key(sessionId)) ?? undefined) } catch { setStored(undefined) }
  }, [sessionId])
  const choose = useCallback((next: string | null) => {
    const value = next ?? OWN
    setStored(value)
    try { window.localStorage.setItem(key(sessionId), value) } catch { /* Not remembered, still applied. */ }
  }, [sessionId])
  return [stored === undefined ? fallback : stored === OWN ? null : stored, choose]
}
