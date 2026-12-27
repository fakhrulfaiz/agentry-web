'use client'

/**
 * The Bot-mode scope for shared pages: the owner's bots are the sources, a chat counts when a bot owns its session
 * (the API tags those with `bot_id`, and `room_id` for a bot chat), and a chat opens in the bot's room. Loads the
 * bots, their latest 100 sessions each, and the bots' computers once.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, BotComputer, OAIAgentSession } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import type { PageScope } from '@/ui/shared/page-scope'
import { cached, remember } from '@/ui/page-cache'
import { chatHref } from './room-navigation'

const SESSIONS_PER_BOT = 100

export interface BotScopeState {
  scope: PageScope | null
  error: string | null
  retry(): void
}

/** Builds the scope from loaded data; pure, so it can be tested. */
/** The bots on each computer, by environment id; a chat's own override is not the bot's computer. */
function usersByEnvironment(bots: readonly Bot[], computers: readonly BotComputer[]): Map<string, string[]> {
  const names = new Map(bots.map((bot) => [bot.id, bot.name] as const))
  const map = new Map<string, string[]>()
  for (const row of computers) {
    const name = names.get(row.bot_id)
    if (row.room_id !== undefined || row.environment_id === null || name === undefined) continue
    map.set(row.environment_id, [...(map.get(row.environment_id) ?? []), name].sort((a, b) => a.localeCompare(b)))
  }
  return map
}

export function buildBotScope(bots: readonly Bot[], sessionsByBot: ReadonlyMap<string, OAIAgentSession[]>, environmentIds: Iterable<string>, computers: readonly BotComputer[] = []): PageScope {
  const owner = new Map<string, { botId: string; session: OAIAgentSession }>()
  for (const [botId, sessions] of sessionsByBot) for (const session of sessions) owner.set(session.id, { botId, session })
  const newestFirst = (a: OAIAgentSession, b: OAIAgentSession) => b.last_active_at - a.last_active_at
  return {
    sources: [...bots].sort((a, b) => a.name.localeCompare(b.name)).map((bot) => ({ id: bot.id, label: bot.name, runsOn: bot.runs_on ?? null })),
    sourceOf: (sessionId) => owner.get(sessionId)?.botId,
    sessions: (source) => [...owner.values()].filter((entry) => source === undefined || source === '' || entry.botId === source).map((entry) => entry.session).sort(newestFirst),
    chatHref: (sessionId) => {
      const entry = owner.get(sessionId)
      return entry === undefined ? '/bots' : chatHref(entry.botId, undefined, entry.session.metadata['room_id'])
    },
    featuredEnvironmentIds: new Set(environmentIds),
    environmentUsers: usersByEnvironment(bots, computers),
  }
}

export function useBotScope(): BotScopeState {
  const [scope, setScope] = useState<PageScope | null>(() => cached<PageScope>('bots.scope') ?? null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const [bots, computers] = await Promise.all([api.listBots(), api.listBotComputers().catch(() => ({ data: [] }))])
        const lists = await Promise.all(bots.data.map((bot) => api.listSessions({ metadata: { bot_id: bot.id }, limit: SESSIONS_PER_BOT })))
        const byBot = new Map(bots.data.map((bot, index) => [bot.id, lists[index]?.data ?? []] as const))
        const environments = computers.data.flatMap((row) => (row.environment_id === null ? [] : [row.environment_id]))
        if (live) setScope(remember('bots.scope', buildBotScope(bots.data, byBot, environments, computers.data)))
      } catch (err) {
        if (isSignedOut(err)) return goToLogin()
        if (live) setError(err instanceof ApiError ? err.message : 'Could not load your bots.')
      }
    })()
    return () => { live = false }
  }, [attempt])

  const retry = useCallback(() => { setError(null); setAttempt((n) => n + 1) }, [])
  return useMemo(() => ({ scope, error, retry }), [scope, error, retry])
}
