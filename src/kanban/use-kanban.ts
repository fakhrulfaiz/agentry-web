'use client'

/**
 * The board's data: cards (polled every 6 s while the tab is visible, and refetched after every action),
 * the saved agents to assign, and the actions. A refused action (409 stale card, parent still open) shows
 * its message and refetches, so the board never keeps a card the API changed.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { KanbanCard, MoveKanbanCardParams, OAIAgent, SandboxEnvironment, UpdateKanbanCardParams, CreateKanbanCardParams } from '@/api/types'
import { canChatIn } from '@/ui/sandboxes/format'
import { goToLogin } from '@/chat/use-conversation'
import { codingTools, type CodingTool } from '@/coding/tools'
import { cached, remember, useCachedState } from '@/ui/page-cache'

export const KANBAN_POLL_MS = 6000

/** Said when a save, move or send back meets a card that changed meanwhile; what was typed stays. */
export const CHANGED = 'This card changed. The latest version is shown; your text is still here.'

export interface KanbanState {
  cards: KanbanCard[] | null
  agents: OAIAgent[]
  /** The owner's coding tools; empty on an older API or when the list fails. */
  tools: CodingTool[]
  /** The sandboxes a coding card can run in (running or stopped). */
  sandboxes: SandboxEnvironment[]
  error: string | null
  actionError: string | null
  showArchived: boolean
  setShowArchived(value: boolean): void
  clearActionError(): void
  reload(): Promise<void>
  create(input: CreateKanbanCardParams): Promise<boolean>
  update(card: KanbanCard, patch: Omit<UpdateKanbanCardParams, 'revision'>): Promise<KanbanCard | undefined>
  move(card: KanbanCard, extra: Omit<MoveKanbanCardParams, 'revision'>): Promise<boolean>
  comment(card: KanbanCard, text: string): Promise<KanbanCard | undefined>
  /** Sends a card in Review or Blocked back with what should change; resolves true when it went. */
  sendBack(card: KanbanCard, text: string): Promise<boolean>
  remove(card: KanbanCard): Promise<boolean>
  dispatch(): Promise<number | undefined>
}

export function useKanban(): KanbanState {
  const [cards, setCards] = useState<KanbanCard[] | null>(() => cached<KanbanCard[]>('kanban.cards') ?? null)
  const [cachedAgents, setAgents] = useCachedState<OAIAgent[]>('kanban.agents')
  const agents = useMemo<OAIAgent[]>(() => cachedAgents ?? [], [cachedAgents])
  const [cachedTools, setTools] = useCachedState<CodingTool[]>('kanban.tools')
  const tools = useMemo<CodingTool[]>(() => cachedTools ?? [], [cachedTools])
  const [cachedSandboxes, setSandboxes] = useCachedState<SandboxEnvironment[]>('kanban.sandboxes')
  const sandboxes = useMemo<SandboxEnvironment[]>(() => cachedSandboxes ?? [], [cachedSandboxes])
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const archived = useRef(showArchived)
  archived.current = showArchived
  // A slow refresh that answers after a newer one is dropped.
  const issued = useRef(0)
  const applied = useRef(0)

  const reload = useCallback(async () => {
    const ticket = ++issued.current
    try {
      const { data } = await api.listKanbanCards(archived.current)
      if (ticket < applied.current) return
      applied.current = ticket
      // The archived view is not what the board opens on.
      if (!archived.current) remember('kanban.cards', data)
      setCards(data)
      setError(null)
    } catch (err) {
      if (ticket < applied.current) return
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load the board.')
    }
  }, [])

  useEffect(() => {
    void reload()
    const tick = () => { if (document.visibilityState === 'visible') void reload() }
    const timer = window.setInterval(tick, KANBAN_POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [reload, showArchived])

  useEffect(() => {
    void api.listAgents().then(page => setAgents(page.data.filter(a => !a.built_in)), () => undefined)
    // Coding cards need these; an older API or a failed read leaves them empty and the board still works.
    void Promise.resolve().then(() => codingTools.list()).then(list => setTools(list.data), () => undefined)
    void Promise.resolve().then(() => api.listSandboxEnvironments()).then(page => setSandboxes(page.data.filter(e => e.provider === 'sandbox' && canChatIn(e))), () => undefined)
  }, [setAgents, setSandboxes, setTools])

  /** Runs an action; a failure shows its message and refetches. */
  const act = useCallback(async <T,>(work: () => Promise<T>, fallback: string): Promise<T | undefined> => {
    setActionError(null)
    try {
      const result = await work()
      await reload()
      return result
    } catch (err) {
      if (isSignedOut(err)) { goToLogin(); return undefined }
      setActionError(err instanceof ApiError ? (err.code === 'stale_revision' ? CHANGED : err.message) : fallback)
      await reload()
      return undefined
    }
  }, [reload])

  return {
    cards, agents, tools, sandboxes, error, actionError, showArchived, setShowArchived,
    clearActionError: () => setActionError(null),
    reload,
    create: async input => (await act(() => api.createKanbanCard(input), 'Could not create the card.')) !== undefined,
    update: (card, patch) => act(() => api.updateKanbanCard(card.id, { ...patch, revision: card.revision }), 'Could not save the card.'),
    move: async (card, extra) => (await act(() => api.moveKanbanCard(card.id, { ...extra, revision: card.revision }), 'Could not move the card.')) !== undefined,
    comment: (card, text) => act(() => api.commentKanbanCard(card.id, text), 'Could not add the comment.'),
    sendBack: async (card, text) => (await act(() => api.sendBackKanbanCard(card.id, { text, revision: card.revision }), 'Could not send the card back.')) !== undefined,
    remove: async card => (await act(() => api.deleteKanbanCard(card.id), 'Could not delete the card.')) !== undefined,
    dispatch: async () => (await act(() => api.dispatchKanban(), 'Could not run the dispatcher.'))?.started.length,
  }
}
