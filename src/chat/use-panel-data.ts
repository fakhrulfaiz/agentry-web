/** What the workspace panel needs from a chat's stream: tasks, jobs, browser, subagents and approvals. */
import { useCallback, useMemo, useRef } from 'react'
import { browserState } from './browser-tools'
import { canvasGroups } from './canvas'
import type { PanelConversation } from './panel-data'
import { splitSubagentActions } from './subagent-actions'
import { deriveTasks } from './tasks'
import { deriveTodos } from './todos'
import { usedScreen } from './used-screen'
import type { useConversation } from './use-conversation'

type Conversation = ReturnType<typeof useConversation>

const NONE: never[] = []

export function usePanelData(agentName: string | undefined, state: Conversation['state'], answer: Conversation['answer']) {
  const answerRef = useRef(answer)
  answerRef.current = answer
  const onAnswer = useCallback<PanelConversation['answer']>((id, a) => answerRef.current(id, a), [])
  const subagents = state.subagents ?? NONE
  const jobs = state.jobs ?? NONE
  const liveCalls = state.liveCalls ?? NONE
  const canvas = useMemo(() => canvasGroups(state.items, liveCalls), [state.items, liveCalls])
  // A subagent's approvals render in its card, not at the end of the chat.
  const split = useMemo(() => splitSubagentActions(state.items), [state.items])
  const subagentItems = useMemo(
    () => new Map(subagents.flatMap(({ subagent, items }) => (items ? [[subagent.id, items] as const] : []))),
    [subagents],
  )
  const history = useMemo(() => ({ turns: state.turns, log: state.log, subagents }), [state.turns, state.log, subagents])
  const panel = useMemo<PanelConversation>(
    () => ({
      agentName,
      tasks: deriveTasks(state.items, subagents, split.bySubagent),
      history,
      jobs,
      subagentViews: state.items.flatMap((v) => (v.kind === 'subagent' ? [v] : [])),
      todos: deriveTodos(state.items),
      browser: browserState(state.items),
      usedScreen: usedScreen(state.items),
      items: subagentItems,
      actions: split.bySubagent,
      answer: onAnswer,
      canvas,
      ...(state.writing === undefined ? {} : { writing: state.writing }),
    }),
    [agentName, state.items, subagents, history, jobs, split.bySubagent, subagentItems, onAnswer, canvas, state.writing],
  )
  return { panel, split, subagentItems, onAnswer }
}
