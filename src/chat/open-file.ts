/** The workspace file open beside the chat, for the composer to name in the next message. */
import { useEffect, useSyncExternalStore } from 'react'

let current: string | null = null
const listeners = new Set<() => void>()

function set(next: string | null): void {
  if (next === current) return
  current = next
  for (const listener of listeners) listener()
}

export const dismissOpenFile = (): void => set(null)

/** Says `path` is open while the caller is mounted. */
export function useOpenFile(path: string | null): void {
  useEffect(() => {
    if (path === null) return
    set(path)
    return () => { if (current === path) set(null) }
  }, [path])
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useOpenFilePath(): string | null {
  return useSyncExternalStore(subscribe, () => current, () => null)
}
