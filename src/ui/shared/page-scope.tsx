'use client'

/**
 * Narrows a page that shows in both modes to a set of "sources" (in Bot mode, the bots): which chats count, a
 * From picker over the sources, where a chat opens, and the computers to list first. Without a provider a page
 * shows everything and opens chats at `/c/{id}`. The provider decides what a source is; pages never say.
 */
import { createContext, useContext, type ReactNode } from 'react'
import type { OAIAgentSession } from '@/api/types'

export interface PageScope {
  /** `runsOn`: the agent outside Agentry that answers for the source, if any. */
  sources: Array<{ id: string; label: string; runsOn?: string | null }>
  /** The source a chat belongs to; `undefined` for a chat outside the scope. */
  sourceOf(sessionId: string): string | undefined
  /** The scope's chats, newest first, optionally one source's. */
  sessions(source?: string): OAIAgentSession[]
  /** Where to open a chat. */
  chatHref(sessionId: string): string
  /** Computers that belong to the sources; listed first. */
  featuredEnvironmentIds: ReadonlySet<string>
  /** The names of the sources working on each featured computer (a shared computer lists them all); absent from an older API. */
  environmentUsers?: ReadonlyMap<string, readonly string[]>
}

const ScopeContext = createContext<PageScope | null>(null)

export function PageScopeProvider({ scope, children }: { scope: PageScope; children: ReactNode }) {
  return <ScopeContext.Provider value={scope}>{children}</ScopeContext.Provider>
}

/** The scope in force, or `null` when the page shows everything. */
export function usePageScope(): PageScope | null {
  return useContext(ScopeContext)
}

/** The address of a chat: in its source's room when the scope owns it, else the plain chat page. */
export function useChatHref(): (sessionId: string) => string {
  const scope = usePageScope()
  return (sessionId) => scope !== null && scope.sourceOf(sessionId) !== undefined ? scope.chatHref(sessionId) : `/c/${encodeURIComponent(sessionId)}`
}
