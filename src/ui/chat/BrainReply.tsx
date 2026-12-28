'use client'

/**
 * A run of the chat's brain (an agent such as Claude Code answering every plain message) read as the chat's own reply:
 * what it says and its steps, as for Agentry's own loop. Nothing names the agent. A run that failed
 * or was stopped keeps its card, for the reason and the way on. Generic: no bot imports.
 */
import { VStack } from '@astryxdesign/core/VStack'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '@/api/client'
import type { OAITurn } from '@/api/types'
import { usePanelConversation } from '@/chat/panel-data'
import { applyItems, initialState, type MessageView, type Writing } from '@/chat/reducer'
import { readShowSteps } from '@/chat/show-steps'
import { ReplyActions } from '@/ui/shared/ReplyActions'
import { brainAppId } from '@/chat/mini-app'
import { Markdown } from './Markdown'
import { PageCards } from './PageCards'
import { WorkingLine } from './Thinking'
import { groupTurns, isQuiet, whileWriting } from './group-turns'
import { TurnGroup } from './TurnGroup'
import { writingLabel } from './WritingNow'

const STEP_POLL_MS = 1_500

/** The run's own items as views: read every 1.5 s while `live`, else once (again when `status` changes). No `runId`: nothing. */
export function useRunViews(sessionId: string, runId: string | undefined, live: boolean, status?: string): MessageView[] | null {
  const [views, setViews] = useState<MessageView[] | null>(null)
  useEffect(() => {
    if (runId === undefined) return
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

/** The newest words as they were written, until the run's own items have them. */
function useNewestWords(writing: Writing | undefined, views: readonly MessageView[], running: boolean): string {
  const [last, setLast] = useState('')
  const text = writing?.text ?? ''
  useEffect(() => { if (text !== '') setLast(text) }, [text])
  if (!running) return ''
  if (text !== '') return text
  const said = views.flatMap((view) => (view.kind === 'assistant' ? [view.text.trim()] : [])).join('\n\n')
  return last !== '' && !said.includes(last.trim()) ? last : ''
}

/**
 * The brain's work and answer. Its words and steps look as in any chat: what it says stays in sight, the steps between
 * fold into one line for each stretch.
 *
 * @param rows - draws steps after each other (`renderRows`).
 * @param row - draws one step (given in, as the message rows draw this component themselves).
 */
export function BrainReply({ sessionId, runId, running, startedAt, pages = [], row, rows }: { sessionId: string; runId: string; running: boolean; /** Unix seconds. */ startedAt: number | undefined; /** Web pages it wrote. */ pages?: readonly string[] | undefined; row: (view: MessageView) => ReactNode; rows: (views: readonly MessageView[], row: (view: MessageView) => ReactNode) => ReactNode }) {
  const { writing: now } = usePanelConversation()
  const writing = running ? now : undefined
  // A step is over when its words stop growing: read at once what became of them.
  const step = useRef({ text: '', count: 0 })
  const text = writing?.text ?? ''
  if (!text.startsWith(step.current.text)) step.current.count += 1
  step.current.text = text
  const read = useRunViews(sessionId, runId, running, running ? `running ${String(step.current.count)}` : 'done')
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set())
  const [showSteps, setShowSteps] = useState(false)
  useEffect(() => setShowSteps(readShowSteps()), [])
  const views = (read ?? []).filter((view) => view.kind !== 'user')
  const words = useNewestWords(writing, views, running)
  // What is being written is not shown twice, and an app shown again only where it was shown last.
  const lastShown = new Map(views.flatMap((view) => { const id = brainAppId(view); return id === undefined ? [] : [[id, view.id] as const] }))
  const shown = views.filter((view, i) => (lastShown.get(brainAppId(view) ?? '') ?? view.id) === view.id && !(i === views.length - 1 && view.kind === 'assistant' && words !== '' && words.startsWith(view.text.trim())))
  const turn: OAITurn = { id: runId, object: 'agent.session.turn', session_id: sessionId, agent_id: '', status: running ? 'in_progress' : 'completed', created_at: startedAt ?? Date.now() / 1000 }
  const { entries, hasLine } = whileWriting(groupTurns(shown, new Map(shown.map((view) => [view.id, runId])), [turn], { live: true }), writing === undefined ? undefined : { text: words }, writing === undefined ? '' : writingLabel({ ...writing, text: words }))
  const answer = shown.findLast((view): view is Extract<MessageView, { kind: 'assistant' }> => view.kind === 'assistant' && view.text !== '')
  if (!running && entries.length === 0) return null
  const doing = writing?.doing
  const isMoving = words !== '' && doing === undefined
  return (
    <VStack gap={3} data-testid="brain-reply">
      {entries.map((entry) => {
        if (entry.type === 'view') return entry.view.kind === 'assistant' ? <Markdown key={entry.view.id} text={entry.view.text} /> : <Fragment key={entry.view.id}>{row(entry.view)}</Fragment>
        // Opened by hand, or closed by hand while steps are always shown.
        const isOpen = turned.has(entry.id) !== showSteps
        return (
          <TurnGroup key={entry.id} group={entry} open={isOpen} onOpenChange={() => setTurned((cur) => { const next = new Set(cur); if (!next.delete(entry.id)) next.add(entry.id); return next })}>
            {rows(entry.views, row)}
          </TurnGroup>
        )
      })}
      {words !== '' && <Markdown text={words} isStreaming />}
      {running && hasLine && !isMoving && (doing !== undefined || isQuiet(entries) || entries.length === 0) && <WorkingLine label={doing === undefined ? 'Thinking…' : writingLabel({ text: words, doing })} />}
      {!running && pages.length > 0 && <PageCards sessionId={sessionId} paths={pages} />}
      {!running && answer !== undefined && <ReplyActions text={answer.text} />}
    </VStack>
  )
}
