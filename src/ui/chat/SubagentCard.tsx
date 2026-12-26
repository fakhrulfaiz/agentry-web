'use client'

/**
 * A subagent the turn delegated to. Collapsed: its name (the delegating call's
 * description), the model it ran, status and duration. Approvals the child is
 * waiting on show under the header, open or closed, and answer through the
 * parent session like any approval. Expanded: what it was asked (the call's
 * prompt, itself collapsed until opened), then the child's own items,
 * rendered with the same message, thinking and tool views. The items come
 * from the conversation's own subagent reads (`SubagentItems`, which the hook
 * keeps current while the child runs), so a card never polls by itself. A
 * card whose items are not provided (a nested child) reads them once when
 * expanded and again when its status changes. Cards nest up to
 * `MAX_SUBAGENT_DEPTH`; deeper ones do not expand.
 */
import { useModelName } from '@/coding/use-harnesses'
import { Card } from '@astryxdesign/core/Card'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { HStack } from '@astryxdesign/core/HStack'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { Button } from '@astryxdesign/core/Button'
import { ArrowTopRightOnSquareIcon, BookmarkIcon, CommandLineIcon, StopIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { setPendingDraft } from '@/agents/draft'
import { subagentDraft } from '@/agents/from-subagent'
import * as stylex from '@stylexjs/stylex'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError } from '@/api/client'
import type { OAIApprovalAction, StoredSessionItem } from '@/api/types'
import { stepWords, taskTitle } from '@/chat/delegation'
import { applyItems, initialState, type MessageView } from '@/chat/reducer'
import { changesLine, clockOf, codingLogo, codingTools, directRunProblem, nearLimit, windowUsedText } from '@/coding/tools'
import { AppLogo } from '@/ui/shared/AppLogo'
import { Markdown } from './Markdown'
import type { ActionAnswer } from '@/chat/use-conversation'
import { usePreviewPanel } from '@/preview/store'
import { ApprovalCard } from './ApprovalCard'
import { Message } from './Message'
import { QuestionCard } from './QuestionCard'

export type SubagentView = Extract<MessageView, { kind: 'subagent' }>

export const MAX_SUBAGENT_DEPTH = 3

/** Subagent id → its saved items, as the conversation last read them. */
export const SubagentItems = createContext<ReadonlyMap<string, StoredSessionItem[]>>(new Map())

/** Subagent id → the approvals and questions it is waiting on (actions with `subagent_id`). */
export const SubagentActions = createContext<ReadonlyMap<string, OAIApprovalAction[]>>(new Map())

const LABEL: Record<string, string> = {
  queued: 'Queued',
  in_progress: 'Working',
  completed: 'Done',
  failed: 'Failed',
  cancelled: 'Cancelled',
}
const COLOR = { completed: 'green', failed: 'red', cancelled: 'gray' } as const
const CLAUDE_TRANSCRIPT_ID = /^[0-9a-f-]{36}$/iu

const styles = stylex.create({
  // As in ReasoningBlock: the header takes the column's width, never its content's.
  header: { contain: 'inline-size', minInlineSize: 0 },
  fixed: { flexShrink: 0 },
  name: { minInlineSize: 0, overflow: 'hidden' },
  model: { flexShrink: 1, minInlineSize: 0, overflow: 'hidden' },
  // Stop keeps a 44px tap area on touch screens.
  stop: { minBlockSize: { default: null, '@media (pointer: coarse)': 44 } },
})

/** `17s`, `2m 5s`. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

const noAnswer = async () => {}

/** The child's items as conversation views (they carry `subagent_id`, which `applyItems` would skip). */
function childViews(subagentId: string, items: StoredSessionItem[]): MessageView[] {
  const own = items.map(({ subagent_id: _child, ...item }) => item as StoredSessionItem)
  return applyItems(initialState(subagentId), own).items
}

/** Seconds since `startedAt`, ticking each second while `running`. */
function useElapsed(view: SubagentView, running: boolean): number | null {
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    if (!running) return
    setNow(Date.now() / 1000)
    const timer = window.setInterval(() => setNow(Date.now() / 1000), 1000)
    return () => window.clearInterval(timer)
  }, [running])
  if (view.startedAt === undefined) return null
  if (view.endedAt !== undefined) return view.endedAt - view.startedAt
  return running ? now - view.startedAt : null
}

const isRunning = (view: SubagentView) => view.status === 'in_progress' || view.status === 'queued'

function Header({ view }: { view: SubagentView }) {
  const running = isRunning(view)
  const elapsed = useElapsed(view, running)
  const duration = elapsed === null ? null : formatDuration(elapsed)
  const coding = view.provider !== undefined
  const nameOf = useModelName(view.model?.includes('/') === true)
  const title = view.titled === true ? taskTitle(view.prompt) : undefined
  return (
    <HStack gap={2} vAlign="center" xstyle={styles.header}>
      <StackItem xstyle={styles.fixed}>
        {coding ? <AppLogo slug={codingLogo(view.provider ?? '')} name={view.name} size={20} /> : <Icon icon={UserGroupIcon} color="secondary" size="sm" />}
      </StackItem>
      <StackItem xstyle={styles.fixed}>
        <Text maxLines={1} weight={view.titled === true ? 'medium' : undefined}>{view.name}</Text>
      </StackItem>
      <StackItem size="fill" xstyle={styles.name}>
        {title !== undefined && <Text type="supporting" color="secondary" maxLines={1} data-testid="subagent-title">{title}</Text>}
      </StackItem>
      {view.model && (
        <StackItem xstyle={styles.model}>
          <Text type="supporting" maxLines={1} data-testid="subagent-model">
            {nameOf(view.model)}
          </Text>
        </StackItem>
      )}
      {duration && (
        <StackItem xstyle={styles.fixed}>
          <Text type="supporting" hasTabularNumbers>
            {duration}
          </Text>
        </StackItem>
      )}
      {running && <Spinner size="sm" aria-label="Working" />}
      {/* A stopped coding run says "Stopped" once, on its state line with Continue. */}
      {(view.titled !== true || view.status === 'failed' || (view.status === 'cancelled' && view.runStatus === undefined)) && (
        <StackItem xstyle={styles.fixed}>
          <Token size="sm" label={view.titled === true && view.status === 'cancelled' ? 'Stopped' : (LABEL[view.status] ?? view.status)} color={COLOR[view.status as keyof typeof COLOR] ?? 'default'} />
        </StackItem>
      )}
    </HStack>
  )
}

/** The child's views, from the conversation's reads or one read of its own; `error` when that failed. */
function useChildViews(view: SubagentView, enabled = true): { views: MessageView[] | null; error: string | null } {
  const read = useContext(SubagentItems).get(view.subagentId)
  const provided = view.steps ?? read
  const [fetched, setFetched] = useState<StoredSessionItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (provided || !enabled) return
    let cancelled = false
    api.subagentItems(view.sessionId, view.subagentId).then(
      (items) => {
        if (cancelled) return
        setFetched(items)
        setError(null)
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : 'Could not load the subagent’s activity.')
      },
    )
    return () => {
      cancelled = true
    }
    // A status change (it finished) loads once more.
  }, [provided, enabled, view.sessionId, view.subagentId, view.status])

  const items = provided ?? fetched
  const views = useMemo(() => (items ? childViews(view.subagentId, items) : null), [items, view.subagentId])
  return { views, error }
}

export function Activity({ view, depth }: { view: SubagentView; depth: number }) {
  const { views, error } = useChildViews(view)
  if (error && !views) return <Text type="supporting">{error}</Text>
  if (!views) return <Spinner size="sm" aria-label="Loading" />
  if (views.length === 0) return <Text type="supporting">No activity yet.</Text>
  return (
    <VStack gap={2} data-testid="subagent-activity">
      {views.map((child) => (
        <Message key={child.id} view={child} answer={noAnswer} depth={depth + 1} />
      ))}
    </VStack>
  )
}

/** What the subagent was asked, collapsed until opened. */
export function Prompt({ text }: { text: string }) {
  return (
    <Collapsible defaultIsOpen={false} chevronPosition="start" trigger={<Text type="supporting">Prompt</Text>} data-testid="subagent-prompt">
      <Text type="supporting">{text}</Text>
    </Collapsible>
  )
}

/** Approvals and questions the child is waiting on, answered through the parent session. */
export function Waiting({ actions, answer }: { actions: OAIApprovalAction[]; answer(actionId: string, a: ActionAnswer): Promise<void> }) {
  return (
    <VStack gap={2} data-testid="subagent-actions">
      {actions.map((action) =>
        action.kind === 'user_question' ? (
          <QuestionCard key={action.id} action={action} answer={answer} />
        ) : (
          <ApprovalCard key={action.id} action={action} answer={answer} />
        ),
      )}
    </VStack>
  )
}

/** What a subagent was asked and what it did so far: the card's expanded body, also the panel's subagent tab. */
export function SubagentTranscript({ view, depth = 1 }: { view: SubagentView; depth?: number }) {
  return (
    <VStack gap={2}>
      {view.prompt && <Prompt text={view.prompt} />}
      <Activity view={view} depth={depth} />
    </VStack>
  )
}

const REASON: Record<string, string> = {
  timeout: 'Timed out',
  lost_session: 'The session was lost',
  other: 'Did not finish',
}

/** Line 2 of a coding run's card: the current step while it runs, else why it ended, with the action that fits. */
function RunState({ view, answer }: { view: SubagentView; answer: boolean }) {
  const running = isRunning(view)
  const [reason, setReason] = useState<string | null>(null)
  const [others, setOthers] = useState<{ id: string; name: string }[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [lost, setLost] = useState(false)
  const failed = view.status === 'failed'
  const stopped = view.status === 'cancelled'
  const limit = failed && view.failure === 'limit'
  const signedOut = failed && view.failure === 'signed_out'
  const { views } = useChildViews(view, running || answer)
  const lastTool = [...(views ?? [])].reverse().find((v): v is Extract<MessageView, { kind: 'tool' }> => v.kind === 'tool')
  const finalAnswer = answer && !running && !stopped ? [...(views ?? [])].reverse().find((v) => v.kind === 'assistant') : undefined
  const provider = view.provider ?? ''
  const { actions: panel } = usePreviewPanel()

  useEffect(() => {
    if (!failed || limit || signedOut) return
    let live = true
    api.subagentTurns(view.sessionId, view.subagentId).then(
      (turns) => { if (live) setReason(turns.findLast((t) => t.error?.message)?.error?.message ?? null) },
      () => undefined,
    )
    return () => { live = false }
  }, [failed, limit, signedOut, view.sessionId, view.subagentId])
  useEffect(() => {
    if (!limit) return
    let live = true
    codingTools.list().then(
      (list) => { if (live) setOthers(list.data.filter((t) => t.signed_in && t.protocol !== 'acp' && t.id !== provider).map((t) => ({ id: t.id, name: t.name }))) },
      () => undefined,
    )
    return () => { live = false }
  }, [limit, provider])

  async function start(to: string, task: string, newSession: boolean, continueRun?: string) {
    setBusy(true)
    setProblem(null)
    setLost(false)
    try {
      await codingTools.run(view.sessionId, { to, task, newSession, continueRun, brain: view.brain })
    } catch (error) {
      setProblem(directRunProblem(error))
      setLost(error instanceof ApiError && error.code === 'run_not_found')
    }
    setBusy(false)
  }

  const warning = nearLimit(view.plan)
  const reached = view.plan?.find((w) => w.status === 'reached' && w.resets_at !== null)
  let text: string | null = null
  if (running) text = lastTool ? stepWords(lastTool.name, lastTool.args) : 'Starting'
  else if (limit) text = `Plan limit reached.${reached?.resets_at != null ? ` Resets ${clockOf(reached.resets_at)}` : ''}`
  else if (signedOut) text = 'Not signed in'
  else if (stopped) text = 'Stopped'
  else if (failed) text = reason ?? REASON[view.failure ?? 'other'] ?? 'Did not finish'
  const changed = view.status === 'completed' ? changesLine(view.changes) : null

  const actions: ReactNode[] = []
  if (!running && failed && !limit && !signedOut && provider !== '') actions.push(<Button key="continue" variant="secondary" size="sm" label="Continue" isLoading={busy} onClick={() => void start(provider, 'Continue where you left off.', false, view.subagentId)} />)
  if (stopped && provider !== '') actions.push(<Button key="continue" variant="secondary" size="sm" label="Continue" isLoading={busy} onClick={() => void start(provider, 'Continue where you left off.', false, view.subagentId)} />)
  if (limit && view.prompt !== undefined) for (const other of others) actions.push(<Button key={other.id} variant="secondary" size="sm" label={`Try with ${other.name}`} isLoading={busy} onClick={() => void start(other.id, view.prompt ?? '', true)} />)
  if (lost && provider !== '') actions.push(<Button key="new-session" variant="secondary" size="sm" label="New session" isLoading={busy} onClick={() => void start(provider, 'Continue where you left off.', true)} />)
  if (signedOut) actions.push(<Button key="sign-in" variant="secondary" size="sm" label="Sign in" href="/plugins?tab=connect-agents" />)

  if (changed !== null) actions.unshift(<Button key="changes" variant="ghost" size="sm" label={changed} aria-label={`${changed}, open in panel`} onClick={() => panel.openView(`sub:${view.subagentId}`, view.name)} />)

  if (text === null && actions.length === 0 && warning === undefined && finalAnswer === undefined && problem === null) return null
  return (
    <VStack gap={2} data-testid="subagent-state">
      {(text !== null || actions.length > 0) && (
        <HStack gap={2} vAlign="center" wrap="wrap">
          {text !== null && <Text type="supporting" color="secondary" role="status" maxLines={1}>{text}</Text>}
          {warning !== undefined && <Text type="supporting" role="status">{windowUsedText(warning)}</Text>}
          {actions}
        </HStack>
      )}
      {text === null && warning !== undefined && <Text type="supporting" role="status">{windowUsedText(warning)}</Text>}
      {problem !== null && <Text type="supporting" role="alert">{problem}</Text>}
      {finalAnswer?.kind === 'assistant' && <Markdown text={finalAnswer.text} />}
    </VStack>
  )
}

export function SubagentCard({
  view,
  depth = 1,
  answer = noAnswer,
}: {
  view: SubagentView
  depth?: number
  /** Answers an approval or question the child is waiting on (the conversation's own answer path). */
  answer?(actionId: string, a: ActionAnswer): Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [stopProblem, setStopProblem] = useState<string | null>(null)
  const { actions: panel } = usePreviewPanel()
  const running = isRunning(view)
  // A finished Claude Code or Codex run can resume its CLI session; no token or config override is ever put in the command (Codex's sessions live in its own home, `CODEX_HOME=~/.agentry/codex`).
  const resumeId = !running && (view.provider === 'claude-code' || view.provider === 'codex') && view.transcriptId !== undefined && CLAUDE_TRANSCRIPT_ID.test(view.transcriptId) ? view.transcriptId : undefined
  const resumeCommand = view.provider === 'codex' ? `CODEX_HOME=~/.agentry/codex codex resume ${resumeId ?? ''}` : `claude --resume ${resumeId ?? ''}`
  const actions = useContext(SubagentActions).get(view.subagentId) ?? []
  const waiting = actions.length > 0 && <Waiting actions={actions} answer={answer} />
  const stateLine = view.runStatus !== undefined ? <RunState view={view} answer={view.direct === true} /> : null
  const stop = async () => {
    setStopping(true)
    setStopProblem(null)
    try {
      await codingTools.stop(view.sessionId, view.subagentId)
    } catch (error) {
      setStopProblem(error instanceof ApiError ? error.message : 'Could not stop it.')
    }
    setStopping(false)
  }
  if (depth >= MAX_SUBAGENT_DEPTH) {
    return (
      <Card padding={3} width="100%" data-testid="subagent-card">
        <VStack gap={2}>
          <Header view={view} />
          {waiting}
        </VStack>
      </Card>
    )
  }
  return (
    <Card padding={3} width="100%" data-testid="subagent-card">
      <VStack gap={2}>
        <HStack gap={1} vAlign="start" wrap="wrap">
          <StackItem size="fill" xstyle={styles.name}>
            <Collapsible isOpen={open} onOpenChange={setOpen} chevronPosition="start" trigger={<Header view={view} />}>
              {open && <SubagentTranscript view={view} depth={depth} />}
            </Collapsible>
          </StackItem>
          <StackItem xstyle={styles.fixed}>
            <HStack gap={0}>
              {running && view.titled === true && (
                <IconButton variant="ghost" size="sm" label="Stop" tooltip="Stop" icon={<Icon icon={StopIcon} size="sm" />} onClick={() => void stop()} isLoading={stopping} xstyle={styles.stop} />
              )}
              {resumeId !== undefined && (
                <IconButton
                  label="Resume in terminal"
                  tooltip="The sandbox user may be asked to sign in"
                  variant="ghost"
                  size="sm"
                  icon={<Icon icon={CommandLineIcon} size="sm" />}
                  onClick={() => panel.openTerminal(resumeCommand)}
                />
              )}
              {!running && view.prompt && view.provider === undefined && (
                <IconButton
                  label="Save as agent"
                  tooltip="Save as agent"
                  variant="ghost"
                  size="sm"
                  icon={<Icon icon={BookmarkIcon} size="sm" />}
                  href="/agents?new=1&draft=1"
                  onClick={() => setPendingDraft(subagentDraft({ name: view.name, prompt: view.prompt ?? '', model: view.model }))}
                />
              )}
              <IconButton label="Open in panel" tooltip="Open in panel" variant="ghost" size="sm" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} onClick={() => panel.openView(`sub:${view.subagentId}`, view.name)} />
            </HStack>
          </StackItem>
        </HStack>
        {stateLine}
        {stopProblem !== null && <Text type="supporting" role="alert">{stopProblem}</Text>}
        {waiting}
      </VStack>
    </Card>
  )
}
