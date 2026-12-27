'use client'

/** What sleeps in the Inbox: kept by the API, so every device agrees; one list for the whole page. */
import { useSyncExternalStore } from 'react'
import { api } from '@/api/client'
import type { Snooze } from '@/api/types'

/** The longest a browser's timer can wait. */
const MAX_WAIT_MS = 2_000_000_000
const NONE: { list: readonly Snooze[]; able: boolean } = { list: [], able: false }
/** `able`: this API can keep them. */
let current = NONE
let timer: ReturnType<typeof setTimeout> | undefined
/** Counts the person's changes: a list asked for before one is old. */
let changes = 0
const listeners = new Set<() => void>()

function set(list: readonly Snooze[]): void {
  current = { list, able: true }
  clearTimeout(timer)
  const next = Math.min(...list.map((one) => Date.parse(one.until)))
  if (Number.isFinite(next)) timer = setTimeout(() => set(current.list.filter((one) => Date.parse(one.until) > Date.now())), Math.min(Math.max(next - Date.now(), 0) + 50, MAX_WAIT_MS))
  for (const listener of listeners) listener()
}

/** Asks the API again; an older one, or no answer, changes nothing. */
export async function loadSnoozes(): Promise<readonly Snooze[]> {
  const before = changes
  try {
    const list = await api.snoozed()
    if (before === changes && Array.isArray(list) && (!current.able || JSON.stringify(list) !== JSON.stringify(current.list))) set(list)
  } catch { /* As before. */ }
  return current.list
}

/** Puts something to sleep until `until`, or wakes it with `null`. */
export async function snooze(id: string, until: Date | null, mark = ''): Promise<void> {
  changes += 1
  const list = await api.snooze(id, until?.toISOString() ?? null, mark)
  changes += 1
  set(list)
}

/** Its sleep, unless it is due or something new happened in it. */
export const asleep = (list: readonly Snooze[], id: string, mark = '', now = Date.now()): Snooze | undefined =>
  list.find((one) => one.id === id && one.mark === mark && Date.parse(one.until) > now)

/** Called when something fell asleep or woke. */
export function onSnoozes(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useSnoozes = () => useSyncExternalStore(onSnoozes, () => current, () => NONE)

/** For tests. */
export function forgetSnoozes(): void { current = NONE; clearTimeout(timer) }

export function snoozeTimes(now: Date): { label: string; at: Date }[] {
  const on = (days: number, hour: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour)
  const monday = ((8 - now.getDay()) % 7) || 7
  return [
    { label: 'In 1 hour', at: new Date(now.getTime() + 3_600_000) },
    ...(now.getHours() < 17 ? [{ label: 'This evening', at: on(0, 18) }] : []),
    { label: 'Tomorrow morning', at: on(1, 9) },
    ...(monday > 1 ? [{ label: 'Monday morning', at: on(monday, 9) }] : []),
  ]
}

/** "18:00", or "Mon 09:00" on another day. */
export function snoozeText(at: Date, now: Date): string {
  const time = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return at.toDateString() === now.toDateString() ? time : `${at.toLocaleDateString('en-GB', { weekday: 'short' })} ${time}`
}
