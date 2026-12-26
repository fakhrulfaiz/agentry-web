'use client'

/** What an agent's picture needs besides its settings (`map.ts`): the names behind the ids it stores. Read when the picture first shows and again each time it does; what was read stays meanwhile. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/api/client'
import type { AgentSkill, InstalledSkill, McpServer, OAIAgent } from '@/api/types'
import { codingTools, type CodingToolList } from '@/coding/tools'

export interface NamesRead {
  agents: OAIAgent[] | null
  hasMoreAgents: boolean
  coding: CodingToolList | null
  skills: AgentSkill[] | null
  library: InstalledSkill[] | null
  own: InstalledSkill[]
  /** The owner's saved MCP servers; read only for an agent that uses some. */
  registry: McpServer[] | null
}

/**
 * @param isShown - the picture is on screen.
 * @param agentId - the saved agent, for its private skills.
 * @param hasRegistry - it uses MCP servers of the owner's list.
 */
export function useMapKnown(isShown: boolean, agentId: string | undefined, hasRegistry: boolean): { names: NamesRead | null; hasFailed: boolean; reload(): void } {
  const [names, setNames] = useState<NamesRead | null>(null)
  const [hasFailed, setHasFailed] = useState(false)
  const turn = useRef(0)
  const reload = useCallback(() => {
    const mine = ++turn.current
    let failed = false
    const read = async <T,>(ask: () => Promise<T>): Promise<T | null> => {
      try { return await ask() } catch { failed = true; return null }
    }
    void Promise.all([
      read(() => api.listAgents()),
      read(() => codingTools.list()),
      read(async () => (await api.listSkills()).data),
      read(() => api.listInstalledSkills('library')),
      agentId === undefined ? [] : read(() => api.listInstalledSkills('agent', agentId)),
      hasRegistry ? read(async () => (await api.listMcpServers()).data) : [],
    ]).then(([agents, coding, skills, library, own, registry]) => {
      if (mine !== turn.current) return
      setNames({ agents: agents?.data ?? null, hasMoreAgents: agents?.has_more === true, coding: Array.isArray(coding?.data) ? coding : null, skills, library, own: own ?? [], registry })
      setHasFailed(failed)
    })
  }, [agentId, hasRegistry])
  useEffect(() => { if (isShown) reload() }, [isShown, reload])
  useEffect(() => () => { turn.current += 1 }, [])
  return { names, hasFailed, reload }
}
