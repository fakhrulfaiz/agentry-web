'use client'

/**
 * A coding run in a chat that has no card stream of its own (a bot chat): the full card while it runs, and afterwards one
 * line, "Claude Code · 3 files · 4m", that opens the run's steps in the panel. Generic: it takes the subagent resource
 * and the session, and knows nothing about bots.
 *
 * A run of the chat's brain is the reply itself: nothing names the agent. While it works `BrainWorking` says its current step, as
 * for Agentry's own loop.
 */
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { CommandLineIcon } from '@heroicons/react/24/outline'
import { useEffect, useMemo, useState } from 'react'
import { api } from '@/api/client'
import type { OAISubagent } from '@/api/types'
import { applyItems, applySubagents, initialState, type MessageView } from '@/chat/reducer'
import { usePreviewPanel } from '@/preview/store'
import { formatDuration, SubagentCard } from './SubagentCard'
import { Thinking } from './Thinking'
import { currentStepLabel } from './TurnGroup'

/** `Claude Code · 3 files · 4m`; the parts that are unknown are left out. */
export function runSummary(run: OAISubagent): string {
  const files = run.changes?.length ?? 0
  const seconds = run.closed_at !== undefined ? run.closed_at - run.created_at : null
  return [
    run.name ?? run.provider ?? 'Agent',
    files > 0 ? `${String(files)} file${files === 1 ? '' : 's'}` : null,
    seconds === null ? null : formatDuration(seconds).replace(/ \d+s$/u, ''),
  ].filter(Boolean).join(' · ')
}

const STEP_POLL_MS = 1_500

/** What the chat's brain is doing now, read from its run while it works. */
export function BrainWorking({ sessionId, run }: { sessionId: string; run: OAISubagent }) {
  const [label, setLabel] = useState('Thinking…')
  useEffect(() => {
    let alive = true
    const read = () => void api.subagentItems(sessionId, run.id).then((items) => {
      const last = applyItems(initialState(run.id), items.map(({ subagent_id: _child, ...item }) => item as typeof items[number])).items.at(-1)
      if (alive) setLabel(last?.kind === 'tool' && last.status === 'running' ? currentStepLabel(last) : 'Thinking…')
    }, () => undefined)
    read()
    const timer = window.setInterval(read, STEP_POLL_MS)
    return () => { alive = false; window.clearInterval(timer) }
  }, [sessionId, run.id])
  return <Thinking label={label} />
}

/** Whether a run is the reply of the chat's brain. Runs stored before the mark existed carry the person's message as their task. */
export function isBrainRun(run: OAISubagent, said: ReadonlySet<string>): boolean {
  return run.brain === true || (run.brain === undefined && run.direct === true && said.has((run.task ?? '').trim()))
}

export function CodingRunEntry({ sessionId, run }: { sessionId: string; run: OAISubagent }) {
  const { actions } = usePreviewPanel()
  const running = run.run_status === 'running' || (run.run_status === undefined && run.status === 'active')
  const view = useMemo(() => applySubagents(initialState(sessionId), [{ subagent: run, turns: [] }]).items.find((v): v is Extract<MessageView, { kind: 'subagent' }> => v.kind === 'subagent'), [sessionId, run])
  // The one line is for a run that completed; any other end keeps the card, with its reason and Continue.
  const ended = run.run_status === 'failed' || run.run_status === 'cancelled' || run.run_status === 'interrupted'
  if ((running || ended) && view !== undefined) return <SubagentCard view={view} />
  return (
    <Button
      variant="ghost"
      size="sm"
      label={runSummary(run)}
      icon={<Icon icon={CommandLineIcon} size="sm" />}
      onClick={() => actions.openView(`sub:${run.id}`, run.name ?? 'Coding run')}
      data-testid="coding-run-line"
    />
  )
}
