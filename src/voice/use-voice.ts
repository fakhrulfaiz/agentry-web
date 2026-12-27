'use client'

/** Whether speech can become text on this Agentry: asked once and shared by every message box. `null` when it cannot. */
import { useEffect, useSyncExternalStore } from 'react'
import { api } from '@/api/client'
import type { VoiceState } from '@/api/types'

const POLL_MS = 1_500
let current: VoiceState | null = null
let asked = false
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

/** Shows a state the API answered; follows a running download. */
export function setVoice(next: VoiceState | null): void {
  current = next
  clearTimeout(timer)
  if (next?.status === 'preparing' && listeners.size > 0) timer = setTimeout(() => void refreshVoice(), POLL_MS)
  for (const listener of listeners) listener()
}

export async function refreshVoice(): Promise<void> {
  asked = true
  try {
    setVoice(await api.voice())
  } catch {
    // An older API, or no answer: a download that was running is asked for again.
    if (current?.status === 'preparing') setVoice(current)
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useVoice(): VoiceState | null {
  useEffect(() => {
    // `isSecureContext` is absent where there is no real browser.
    if (!asked && typeof window.isSecureContext === 'boolean') void refreshVoice()
    else if (current?.status === 'preparing') setVoice(current)
  }, [])
  return useSyncExternalStore(subscribe, () => current, () => null)
}
