'use client'

/**
 * The coding tools the composer's `@` menu lists (an ACP tool that is not installed is left out), with why one cannot be used right now: signed out, no sandbox, or a
 * run still going in this sandbox. Reads the owner's list once; the rest comes from the chat (its sandbox, its runs).
 */
import { useEffect, useMemo, useState } from 'react'
import { codingTools, isMissingAcp, type CodingTool } from '@/coding/tools'
import type { CodingMentionTool } from './coding-mention'

export function useCodingMentions(input: {
  /** The chat runs in a sandbox (or, on the new-chat page, one is chosen). */
  sandbox: boolean
  /** The provider ids of this chat's coding runs, and whether one is running now. */
  runs: readonly { provider: string; running: boolean }[]
  /** Turn the menu off (a chat without a session to start in). */
  enabled?: boolean
}): CodingMentionTool[] {
  const [tools, setTools] = useState<CodingTool[]>([])
  const enabled = input.enabled !== false
  useEffect(() => {
    if (!enabled) return
    let live = true
    codingTools.list().then(
      (list) => { if (live) setTools(list.data) },
      () => { if (live) setTools([]) },
    )
    return () => { live = false }
  }, [enabled])
  const { sandbox, runs } = input
  return useMemo(() => {
    const busy = runs.some((r) => r.running)
    return tools.filter((tool) => !isMissingAcp(tool)).map((tool): CodingMentionTool => {
      const reason = !tool.signed_in ? 'Sign in first' : !sandbox ? 'Needs a sandbox' : busy ? 'Busy' : undefined
      return { id: tool.id, name: tool.name, hasSession: runs.some((r) => r.provider === tool.id), model: tool.model, ...(reason === undefined ? {} : { reason }) }
    })
  }, [tools, sandbox, runs])
}
