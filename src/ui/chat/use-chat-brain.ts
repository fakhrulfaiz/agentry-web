'use client'
/**
 * The agent a chat uses as its brain (null: Agentry's own loop). The person's choice for this chat is remembered in this
 * browser ("agentry" on purpose); a chat with no choice follows the owner's default brain.
 */
import { useCallback, useEffect, useState } from 'react'
import { isOutside, type Brain, type ToolBrain } from '@/coding/brain'
import { codingTools } from '@/coding/tools'
import { cached, remember } from '@/ui/page-cache'

const key = (sessionId: string): string => `agentry.brain.${sessionId}`
const OWN = 'agentry'

/** The owner's default brain: `undefined` until read, null for Agentry's own loop or when it cannot be read. */
export function useDefaultBrain(): Brain | null | undefined {
  const [brain, setBrain] = useState<Brain | null | undefined>(() => cached<Brain | null>('brain.default'))
  useEffect(() => {
    let alive = true
    void codingTools.list().then((list) => { const next = remember('brain.default', list?.default_brain ?? null); if (alive) setBrain(next) }, () => { if (alive) setBrain(null) })
    return () => { alive = false }
  }, [])
  return brain
}

/** The owner's default brain when it is an agent Agentry runs; null for anything else (an external agent is taken by a chat when it is made), `undefined` until read. */
export function useDefaultToolBrain(): ToolBrain | null | undefined {
  const brain = useDefaultBrain()
  return brain === undefined ? undefined : brain === null || isOutside(brain) ? null : brain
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
