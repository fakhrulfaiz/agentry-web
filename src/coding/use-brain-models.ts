'use client'

/** What a brain answers when it is asked for its models. The API finds them without a prompt and keeps them, so this is asked only for an agent whose list it does not have yet. */
import { useEffect, useState } from 'react'
import { entryOf, isOutside, type Brain } from './brain'
import { AGENTS_CHANGED } from './use-harnesses'
import { codingTools, customAgents, type AgentCheck, type Harness } from './tools'

const CUSTOM = 'custom:'
const FAILED: AgentCheck = { ok: false }

/** `look` is null until something was asked and answered; an agent that is not ready is not asked. */
export function useBrainModels(brain: Brain | null, harnesses: readonly Harness[]): { look: AgentCheck | null; isLoading: boolean } {
  const entry = brain === null ? undefined : entryOf(brain, harnesses)
  const wanted = brain !== null && !isOutside(brain) && entry?.available === true && entry.models === undefined ? brain.tool : null
  const [answer, setAnswer] = useState<{ tool: string; look: AgentCheck } | null>(null)
  /** Changes of an agent since this was shown: an updated one may offer other models. */
  const [changes, setChanges] = useState(0)
  useEffect(() => {
    const told = () => setChanges((n) => n + 1)
    window.addEventListener(AGENTS_CHANGED, told)
    return () => window.removeEventListener(AGENTS_CHANGED, told)
  }, [])
  useEffect(() => {
    if (wanted === null) return
    let live = true
    const keep = (look: AgentCheck | undefined) => { if (live) setAnswer({ tool: wanted, look: look ?? FAILED }) }
    void Promise.resolve().then(() => (wanted.startsWith(CUSTOM) ? customAgents.check(wanted.slice(CUSTOM.length)) : codingTools.models(wanted, changes > 0))).then(keep, () => keep(FAILED))
    return () => { live = false }
  }, [wanted, changes])
  const look = wanted !== null && answer?.tool === wanted ? answer.look : null
  return { look, isLoading: wanted !== null && look === null }
}
