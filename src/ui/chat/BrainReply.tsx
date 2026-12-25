'use client'

/**
 * A run of the chat's brain (an agent such as Claude Code answering every plain message) read as the chat's own reply:
 * its current step while it works, as for Agentry's own loop, then its answer. Nothing names the agent. A run that failed
 * or was stopped keeps its card, for the reason and the way on. Generic: no bot imports.
 */
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { applyItems, initialState, type MessageView } from '@/chat/reducer'
import { ReplyActions } from '@/ui/shared/ReplyActions'
import { Markdown } from './Markdown'
import { Thinking } from './Thinking'
import { currentStepLabel } from './TurnGroup'

const STEP_POLL_MS = 1_500

/** The run's own items as views: read every 1.5 s while `live`, else once (again when `status` changes). */
export function useRunViews(sessionId: string, runId: string, live: boolean, status?: string): MessageView[] | null {
  const [views, setViews] = useState<MessageView[] | null>(null)
  useEffect(() => {
    let alive = true
    const read = () => void api.subagentItems(sessionId, runId).then((items) => {
      if (alive) setViews(applyItems(initialState(runId), items.map(({ subagent_id: _child, ...item }) => item as typeof items[number])).items)
    }, () => undefined)
    read()
    const timer = live ? window.setInterval(read, STEP_POLL_MS) : undefined
    return () => { alive = false; if (timer !== undefined) window.clearInterval(timer) }
  }, [sessionId, runId, live, status])
  return views
}

/** What the brain is doing now. */
function stepLabel(views: MessageView[] | null): string {
  const last = views?.at(-1)
  return last?.kind === 'tool' && last.status === 'running' ? currentStepLabel(last) : 'Thinking…'
}

/** The brain's step while it runs, its answer once it has one. */
export function BrainReply({ sessionId, runId, running }: { sessionId: string; runId: string; running: boolean }) {
  const views = useRunViews(sessionId, runId, running, running ? 'running' : 'done')
  if (running) return <Thinking label={stepLabel(views)} />
  const answer = [...(views ?? [])].reverse().find((view): view is Extract<MessageView, { kind: 'assistant' }> => view.kind === 'assistant' && view.text !== '')
  return answer === undefined ? null : <><Markdown text={answer.text} /><ReplyActions text={answer.text} /></>
}
