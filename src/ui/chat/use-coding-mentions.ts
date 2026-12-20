'use client'

/**
 * The coding tools the composer's `@` menu lists, with why one cannot be used right now: not installed, signed out, an ACP
 * tool outside This computer, no sandbox, or a run still going in this sandbox. Reads the owner's list once (and, for a chat
 * in an environment, which kind it is); the rest comes from the chat (its environment, its runs).
 */
import { useEffect, useMemo, useState } from 'react'
import { api } from '@/api/client'
import { codingTools, isAcp, type CodingTool } from '@/coding/tools'
import type { ToolNotice } from '@/ui/shared/ToolStatusBanner'
import type { CodingMentionTool } from './coding-mention'

/** The banner a tool needs, if any: an ACP tool that is missing, or one whose last run in this chat ended asking for a sign-in. */
function noticeOf(tool: CodingTool, lastFailure: string | undefined): ToolNotice | undefined {
  if (!isAcp(tool)) return undefined
  if (tool.installed !== true) return { state: 'not_installed', ...(tool.install_command === undefined ? {} : { install: tool.install_command }) }
  return lastFailure === 'signed_out' ? { state: 'sign_in', command: tool.command ?? tool.id } : undefined
}

export function useCodingMentions(input: {
  /** The chat runs in a sandbox or on This computer (or, on the new-chat page, one is chosen). */
  sandbox: boolean
  /** The chat's environment, so a chat on This computer can be told from a sandbox chat; ACP tools run on This computer only. */
  environmentId?: string
  /** The provider ids of this chat's coding runs (oldest first), whether one is running now, and why it failed. */
  runs: readonly { provider: string; running: boolean; failure?: string | null }[]
  /** Turn the menu off (a chat without a session to start in). */
  enabled?: boolean
}): CodingMentionTool[] {
  const [tools, setTools] = useState<CodingTool[]>([])
  const [hostIds, setHostIds] = useState<ReadonlySet<string> | undefined>(undefined)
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
  const wantsEnvironment = enabled && input.environmentId !== undefined && input.environmentId !== ''
  useEffect(() => {
    if (!wantsEnvironment) return
    let live = true
    api.listSandboxEnvironments().then(
      (page) => { if (live) setHostIds(new Set(page.data.filter((env) => env.provider === 'host').map((env) => env.id))) },
      () => { if (live) setHostIds(undefined) },
    )
    return () => { live = false }
  }, [wantsEnvironment])
  const { sandbox, runs, environmentId } = input
  return useMemo(() => {
    const busy = runs.some((r) => r.running)
    // Known only once the environments are read; until then an ACP tool is not blocked.
    const onHost = !sandbox ? false : environmentId === undefined || environmentId === '' || hostIds === undefined ? undefined : hostIds.has(environmentId)
    return tools.map((tool): CodingMentionTool => {
      const last = runs.filter((r) => r.provider === tool.id).at(-1)
      const notice = noticeOf(tool, last?.failure ?? undefined)
      const reason = isAcp(tool) && tool.installed !== true ? 'Not installed'
        : !tool.signed_in ? 'Sign in first'
          : isAcp(tool) && (!sandbox || onHost === false) ? 'This computer only'
            : !sandbox ? 'Needs a sandbox' : busy ? 'Busy' : undefined
      return { id: tool.id, name: tool.name, hasSession: last !== undefined, model: tool.model, ...(reason === undefined ? {} : { reason }), ...(notice === undefined ? {} : { notice }) }
    })
  }, [tools, sandbox, runs, environmentId, hostIds])
}
