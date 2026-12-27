'use client'
/**
 * The agent a chat uses as its brain (null: Agentry's own loop). The person's choice for this chat is kept with the chat, so
 * every device has it ("agentry" on purpose); a chat with no choice follows the owner's default brain.
 */
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api/client'
import { isOutside, type Brain, type ToolBrain } from '@/coding/brain'
import { codingTools } from '@/coding/tools'
import { cached, remember } from '@/ui/page-cache'

const key = (sessionId: string): string => `agentry.brain.${sessionId}`
const OWN = 'agentry'
export const CHAT_BRAIN_KEY = 'chat_brain'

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

/** @param saved - the chat's `metadata.chat_brain`; undefined while the chat loads or when nobody chose. */
export function useChatBrain(sessionId: string, saved: string | undefined, fallback: string | null = null): [string | null, (tool: string | null) => void] {
  const [stored, setStored] = useState<string | undefined>(undefined)
  // Read after mounting so the server's markup and the first client render match. A choice from before 0.13 is only in this browser.
  useEffect(() => {
    if (saved !== undefined) return setStored(saved)
    try { setStored(window.localStorage.getItem(key(sessionId)) ?? undefined) } catch { setStored(undefined) }
  }, [sessionId, saved])
  const choose = useCallback((next: string | null) => {
    const value = next ?? OWN
    setStored(value)
    void Promise.resolve().then(() => api.updateMetadata(sessionId, { [CHAT_BRAIN_KEY]: value })).then(() => {
      try { window.localStorage.removeItem(key(sessionId)) } catch { /* It is on the server now. */ }
    }, () => {
      try { window.localStorage.setItem(key(sessionId), value) } catch { /* Not remembered, still applied. */ }
    })
  }, [sessionId])
  return [stored === undefined ? fallback : stored === OWN ? null : stored, choose]
}
