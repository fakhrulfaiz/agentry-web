'use client'

import { useCallback, useSyncExternalStore } from 'react'

/**
 * A small shared store between a page and its section panel (the panel lists what the page found, and what the panel
 * selects the page shows). Keys are plain strings; a value is replaced, never merged.
 */
const values = new Map<string, unknown>()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function write(key: string, value: unknown): void {
  if (Object.is(values.get(key), value)) return
  values.set(key, value)
  for (const listener of [...listeners]) listener()
}

/** The value under `key` and a setter; `initial` stands in until something writes. */
export function usePanelState<T>(key: string, initial: T): [T, (next: T | ((current: T) => T)) => void] {
  const value = useSyncExternalStore(subscribe, () => (values.has(key) ? (values.get(key) as T) : initial), () => initial)
  const set = useCallback((next: T | ((current: T) => T)) => {
    const current = values.has(key) ? (values.get(key) as T) : initial
    write(key, typeof next === 'function' ? (next as (current: T) => T)(current) : next)
    // `initial` is a stable literal at each call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [value, set]
}
