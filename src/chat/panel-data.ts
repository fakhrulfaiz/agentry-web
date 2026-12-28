'use client'

/** The open conversation's state the preview panel's Tasks, Plan and subagent tabs read (provided by `Conversation`, never refetched). */
import { createContext, useContext } from 'react'
import type { OAIApprovalAction, OAIJob, OAITurn, StoredSessionItem } from '@/api/types'
import { EMPTY_BROWSER, type BrowserState } from './browser-tools'
import type { CanvasGroup } from './canvas'
import type { TaskRow } from './tasks'
import type { SubagentView } from './tasks'
import type { Todo } from './todos'
import type { UsedScreen } from './used-screen'
import type { SubagentActivity, Writing } from './reducer'
import type { ActionAnswer } from './use-conversation'

export interface PanelConversation {
  /** The open chat's id (the canvas saves edits against it). */
  sessionId?: string
  /** This chat's agent name, for its line in the picture of subagents. */
  agentName?: string
  tasks: TaskRow[]
  /** What the picture of the chat's subagents is made from. */
  history?: { turns: OAITurn[]; log: StoredSessionItem[]; subagents: SubagentActivity[] }
  /** Background jobs (commands the agent runs in the background), oldest first. */
  jobs: OAIJob[]
  subagentViews: SubagentView[]
  todos: Todo[]
  /** The web browser's page, screenshot and history (Browser tab). */
  browser: BrowserState
  /** The desktop or own window the agent worked on last. */
  usedScreen?: { key: string; screen: UsedScreen } | null
  items: ReadonlyMap<string, StoredSessionItem[]>
  actions: ReadonlyMap<string, OAIApprovalAction[]>
  answer(actionId: string, a: ActionAnswer): Promise<void>
  /** Websites and slides for the canvas; absent where there is no canvas (bot rooms, Ask Agentry). */
  canvas?: CanvasGroup[]
  /** What the agent that answers the chat writes or does now, before that is a step. */
  writing?: Writing
  /** A turn is under way, from the message being sent until it ends. */
  isWorking?: boolean
  /** Sends a chat message; absent while a turn runs. */
  send?(text: string): void
}

export const EMPTY_PANEL: PanelConversation = {
  tasks: [],
  jobs: [],
  subagentViews: [],
  todos: [],
  browser: EMPTY_BROWSER,
  items: new Map(),
  actions: new Map(),
  answer: async () => {},
}

export const PanelConversationContext = createContext<PanelConversation>(EMPTY_PANEL)

export const usePanelConversation = () => useContext(PanelConversationContext)
