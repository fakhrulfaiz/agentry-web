'use client'

/**
 * The panel at the right of a chat that says how it stands: where it works, who answers, the agent's to-do list with what
 * is ticked off, its helpers and background commands, and what it changed. Each part shows only when there is something
 * to say. The panel's switch is remembered in this browser.
 */
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Spinner } from '@astryxdesign/core/Spinner'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import { CommandLineIcon, CpuChipIcon, DocumentPlusIcon, FolderIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { CheckCircleIcon } from '@heroicons/react/24/solid'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode, type SVGProps } from 'react'
import { api } from '@/api/client'
import type { OAIAgentSession, TurnChangesListEntry } from '@/api/types'
import { isLiveJob, jobTitle, jobViewKey } from '@/chat/jobs'
import { usePanelConversation } from '@/chat/panel-data'
import { deriveTodos, todoCount, type Todo } from '@/chat/todos'
import { usePreviewPanel } from '@/preview/store'
import { useRunViews } from './BrainReply'
import { LineCounts } from './ChangesCard'
import { useChatPlace } from './ChatEnvironmentChip'

const KEY = 'agentry:chat-overview'

const styles = stylex.create({
  panel: { inlineSize: { default: 300, '@media (max-width: 767px)': '100%' }, flexShrink: 0, blockSize: '100%', overflowY: 'auto', borderInlineStartWidth: { default: 1, '@media (max-width: 767px)': 0 }, borderInlineStartStyle: 'solid', borderInlineStartColor: colorVars['--color-border'], padding: 16, boxSizing: 'border-box' },
  section: { paddingBlockEnd: 16, borderBlockEndWidth: { default: 1, ':last-child': 0 }, borderBlockEndStyle: 'solid', borderBlockEndColor: colorVars['--color-border'] },
  title: { fontSize: 14, lineHeight: 1.4 },
  row: { appearance: 'none', borderStyle: 'none', padding: 0, inlineSize: '100%', textAlign: 'start', cursor: 'pointer', color: 'inherit', font: 'inherit', backgroundColor: 'transparent' },
  ring: { inlineSize: 16, blockSize: 16, flexShrink: 0, borderRadius: '50%', borderWidth: 1.5, borderStyle: 'solid', borderColor: colorVars['--color-border'], boxSizing: 'border-box' },
  mark: { flexShrink: 0, inlineSize: 18, blockSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  done: { textDecorationLine: 'line-through' },
})

/** Whether the panel is wanted, kept in this browser. */
export function useOverviewSwitch(): [boolean, (open: boolean) => void] {
  const [isOpen, setOpen] = useState(false)
  useEffect(() => {
    try { setOpen(localStorage.getItem(KEY) === '1') } catch { /* blocked storage: closed */ }
  }, [])
  const change = useCallback((open: boolean) => {
    setOpen(open)
    try { if (open) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY) } catch { /* it lasts for this page */ }
  }, [])
  return [isOpen, change]
}

function Section({ title, end, children }: { title: string; end?: ReactNode; children: ReactNode }) {
  return (
    <VStack gap={2} xstyle={styles.section} role="group" aria-label={title}>
      <HStack gap={2} vAlign="center" hAlign="between">
        <Heading level={2} xstyle={styles.title}>{title}</Heading>
        {end}
      </HStack>
      {children}
    </VStack>
  )
}

function Row({ icon, label, end, onOpen }: { icon: ComponentType<SVGProps<SVGSVGElement>> | ReactNode; label: string; end?: ReactNode; onOpen?: (() => void) | undefined }) {
  const content = (
    <HStack gap={2} vAlign="center">
      {typeof icon === 'function' || (typeof icon === 'object' && icon !== null && 'render' in icon) ? <Icon icon={icon as ComponentType<SVGProps<SVGSVGElement>>} size="sm" color="secondary" /> : icon as ReactNode}
      <StackItem size="fill"><Text maxLines={1}>{label}</Text></StackItem>
      {end}
    </HStack>
  )
  return onOpen === undefined ? content : <button type="button" aria-label={`Open ${label}`} onClick={onOpen} {...stylex.props(styles.row)}>{content}</button>
}

const SAID: Record<Todo['status'], string> = { completed: 'Done', in_progress: 'In progress', pending: 'To do' }

/** The to-do list with its ticks. */
export function TodoTicks({ todos, isWorking = false }: { todos: Todo[]; isWorking?: boolean }) {
  return (
    <VStack gap={2} role="list" data-testid="todo-ticks">
      {todos.map((todo, i) => (
        <HStack key={i} gap={2} vAlign="start" role="listitem" data-status={todo.status}>
          <span role="img" aria-label={SAID[todo.status]} {...stylex.props(styles.mark)}>
            {todo.status === 'completed' ? <Icon icon={CheckCircleIcon} size="sm" color="success" /> : todo.status === 'in_progress' && isWorking ? <Spinner size="sm" aria-label="In progress" /> : <span {...stylex.props(styles.ring)} />}
          </span>
          <StackItem size="fill">
            <Text color={todo.status === 'completed' ? 'secondary' : undefined} weight={todo.status === 'in_progress' ? 'medium' : undefined} xstyle={todo.status === 'completed' && styles.done}>{todo.content}</Text>
          </StackItem>
        </HStack>
      ))}
    </VStack>
  )
}

/** What the chat's turns changed, read again when a turn ends. */
function useChanges(sessionId: string, isWorking: boolean): { files: number; added: number; deleted: number } | null {
  const [turns, setTurns] = useState<TurnChangesListEntry[]>([])
  useEffect(() => {
    if (isWorking) return
    const control = new AbortController()
    Promise.resolve().then(() => api.sessionChanges(sessionId, control.signal)).then((found) => { if (!control.signal.aborted) setTurns(found.data) }, () => undefined)
    return () => control.abort()
  }, [sessionId, isWorking])
  const sum = (of: (turn: TurnChangesListEntry) => number) => turns.reduce((total, turn) => total + of(turn), 0)
  return turns.length === 0 ? null : { files: sum((t) => t.total), added: sum((t) => t.added), deleted: sum((t) => t.deleted) }
}

/** @param isPlain - inside a panel that has its own frame and room. */
export function ChatOverview({ sessionId, environment, projectId, answeredBy, isPlain = false }: { sessionId: string; environment?: OAIAgentSession['environment'] | undefined; projectId?: string | null | undefined; answeredBy?: string | undefined; isPlain?: boolean }) {
  const { todos: listed, tasks, jobs, subagentViews, isWorking = false } = usePanelConversation()
  // An agent that answers beside the chat keeps its list in its own run.
  const run = subagentViews.findLast((view) => view.brain === true)
  const steps = useRunViews(sessionId, run?.subagentId, run?.status === 'in_progress', run?.status)
  const ownList = useMemo(() => deriveTodos(steps ?? []), [steps])
  const todos = listed.length > 0 ? listed : ownList
  const answering = new Set(subagentViews.filter((view) => view.brain === true).map((view) => view.subagentId))
  const helpers = tasks.filter((task) => !answering.has(task.id))
  const { actions } = usePreviewPanel()
  const place = useChatPlace(environment, projectId)
  const changes = useChanges(sessionId, isWorking)
  const live = jobs.filter(isLiveJob)
  return (
    <VStack gap={4} xstyle={!isPlain && styles.panel} role="complementary" aria-label="About this chat" data-testid="chat-overview">
      <Section title="Environment">
        {answeredBy !== undefined && <Row icon={CpuChipIcon} label={answeredBy} />}
        {place !== null && <Row icon={place.kind === 'project' ? FolderIcon : <StatusDot variant={place.variant} label={place.label} />} label={place.label} />}
        <Row icon={CommandLineIcon} label="Files and terminal" onOpen={actions.toggle} />
      </Section>
      {todos.length > 0 && (
        <Section title="To-do" end={<Text type="supporting" hasTabularNumbers>{todoCount(todos)}</Text>}>
          <TodoTicks todos={todos} isWorking={isWorking || run?.status === 'in_progress'} />
        </Section>
      )}
      {(helpers.length > 0 || live.length > 0) && (
        <Section title="Helpers">
          {helpers.map((task) => <Row key={task.id} icon={task.status === 'running' ? <Spinner size="sm" aria-label="Working" /> : UserGroupIcon} label={task.name} end={task.waiting > 0 ? <Text type="supporting">Needs you</Text> : task.status === 'failed' ? <Text type="supporting">Failed</Text> : undefined} onOpen={() => actions.openView(`sub:${task.id}`, task.name)} />)}
          {live.map((job) => <Row key={job.id} icon={<Spinner size="sm" aria-label="Running" />} label={jobTitle(job)} onOpen={() => actions.openView(jobViewKey(job.id), jobTitle(job))} />)}
        </Section>
      )}
      {changes !== null && (
        <Section title="Changes">
          <Row icon={DocumentPlusIcon} label={`${String(changes.files)} ${changes.files === 1 ? 'file' : 'files'}`} end={<LineCounts added={changes.added} deleted={changes.deleted} />} onOpen={() => actions.openView('changes', 'Changes')} />
        </Section>
      )}
    </VStack>
  )
}
