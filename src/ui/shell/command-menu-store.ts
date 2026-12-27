'use client'

/** Whether the Ctrl+K menu is open; the sidebar's search button and the shortcut both open it. */
import { useSyncExternalStore } from 'react'

let isOpen = false
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

export const commandMenu = {
  use: (): boolean => useSyncExternalStore(subscribe, () => isOpen, () => false),
  set(next: boolean): void {
    if (next === isOpen) return
    isOpen = next
    for (const listener of listeners) listener()
  },
}
