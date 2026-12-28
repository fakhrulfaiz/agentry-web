'use client'

/** What can answer a chat, read once and shared for half a minute: for the places that only need an agent's name. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { memoize } from '@/api/memo'
import { externalAgents } from '@/agents/external'
import { cached, remember } from '@/ui/page-cache'
import { modelName } from './brain'
import { harnesses, type Harness } from './tools'

const NONE: Harness[] = []
/** Sent when an agent was installed, updated or signed in: lists of agents and their models are read again. */
export const AGENTS_CHANGED = 'agentry:host-agents-changed'

export const harnessesMemo = memoize(async () => remember('harnesses', (await harnesses.list()).data ?? NONE), 30_000)

/** The list; empty until read, on an error, and while `enabled` is false (nothing is asked then). */
export function useHarnesses(enabled = true): Harness[] {
  const [list, setList] = useState<Harness[]>(() => cached<Harness[]>('harnesses') ?? NONE)
  useEffect(() => {
    if (!enabled) return
    let live = true
    const read = () => void harnessesMemo.get().then((data) => { if (live) setList(data) }, () => undefined)
    const again = () => { harnessesMemo.clear(); read() }
    read()
    window.addEventListener(AGENTS_CHANGED, again)
    return () => { live = false; window.removeEventListener(AGENTS_CHANGED, again) }
  }, [enabled])
  return list
}

/** The external agents (`null` until the list is read, none when it cannot be), and a call that reads them again. */
export function useExternalAgents(): [Harness[] | null, () => void] {
  const [list, setList] = useState<Harness[] | null>(() => { const last = cached<Harness[]>('harnesses'); return last === undefined ? null : externalAgents(last) })
  const live = useRef(true)
  const read = useCallback(() => {
    harnessesMemo.get().then((data) => { if (live.current) setList(externalAgents(data)) }, () => { if (live.current) setList((now) => now ?? NONE) })
  }, [])
  useEffect(() => {
    live.current = true
    read()
    return () => { live.current = false }
  }, [read])
  return [list, useCallback(() => { harnessesMemo.clear(); read() }, [read])]
}

/** Turns a stored model id into words (see `modelName`); an ordinary model keeps its id. */
export function useModelName(enabled = true): (id: string) => string {
  const list = useHarnesses(enabled)
  return useCallback((id: string) => modelName(id, list), [list])
}
