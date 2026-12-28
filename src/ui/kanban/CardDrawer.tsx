'use client'

/**
 * A card's drawer: edit title, details, priority, agent and parents; the status actions; comments; and the run
 * history with a link to the chat each run worked in. Presentational: the page owns the data and the actions.
 */
import { XMarkIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Divider } from '@astryxdesign/core/Divider'
import { Drawer } from '@astryxdesign/core/Drawer'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Link } from '@astryxdesign/core/Link'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Timestamp } from '@astryxdesign/core/Timestamp'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import type { KanbanCard, KanbanCoding, KanbanStatus, OAIAgent, SandboxEnvironment } from '@/api/types'
import { changesLine, type CodingTool } from '@/coding/tools'
import { assigneeValue, lastRun, toolName } from '@/kanban/coding'
import { COLUMNS, STATUS_LABEL, dragAction, nextActions, type DragAction } from '@/kanban/columns'
import { useSectionHref } from '@/ui/shell/section-href'
import { Markdown } from '@/ui/chat/Markdown'
import { labelsOf } from '@/kanban/planning'
import { AssigneeFields, PlanningFields, assigneeComplete, assigneeOf } from './CardDialogs'

const NONE = ''
const NO_TOOLS: readonly CodingTool[] = []
const NO_SANDBOXES: readonly SandboxEnvironment[] = []

/** The Assignee field's two values for a card. */
function assigneeFields(card: KanbanCard): { value: string; sandbox: string } {
  return { value: assigneeValue({ assignee: card.assignee, coding: card.coding }), sandbox: card.coding?.environment_id ?? NONE }
}

const styles = stylex.create({
  // Touch screens get 44px tap targets.
  tap: { minBlockSize: { default: null, '@media (pointer: coarse)': 44 } },
})

export function CardDrawer({ card, cards, agents, tools = NO_TOOLS, sandboxes = NO_SANDBOXES, problem = null, onDismissProblem, onClose, onSave, onMove, onComment, onSendBack, onDelete }: {
  card: KanbanCard | null
  cards: readonly KanbanCard[]
  agents: readonly OAIAgent[]
  /** Coding tools and sandboxes to offer; empty where coding cards are not offered. */
  tools?: readonly CodingTool[]
  sandboxes?: readonly SandboxEnvironment[]
  /** What the last action said went wrong (a changed card, a refused move); shown at the top. */
  problem?: string | null
  onDismissProblem?(): void
  onClose(): void
  onSave(card: KanbanCard, patch: { title: string; body: string; priority: number; assignee: string | null; coding: KanbanCoding | null; parents: string[]; labels?: string[]; due_on?: string | null }): Promise<void>
  /** A move that needs input is handed to the page's dialog; a plain one runs at once. */
  onMove(card: KanbanCard, action: DragAction): void
  onComment(card: KanbanCard, text: string): Promise<void>
  /** Resolves true when the card went back; a refused send back keeps the text. */
  onSendBack?(card: KanbanCard, text: string): Promise<boolean>
  onDelete(card: KanbanCard): Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [priority, setPriority] = useState('0')
  const [assignee, setAssignee] = useState(NONE)
  const [sandbox, setSandbox] = useState(NONE)
  const [parents, setParents] = useState<string[]>([])
  const [labels, setLabels] = useState<string[]>([])
  const [dueOn, setDueOn] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [change, setChange] = useState('')
  const [busy, setBusy] = useState(false)
  const section = useSectionHref()
  const top = useRef<HTMLElement>(null)
  // Re-seed the form when another card opens, or when the card changed on the server and nothing here is edited;
  // a refresh (an agent comment, the dispatcher) never wipes what is being typed.
  const seeded = useRef<KanbanCard | null>(null)
  const seed = card === null ? '' : `${card.id}:${String(card.revision)}`
  useEffect(() => {
    if (card === null) { seeded.current = null; return }
    const prev = seeded.current
    const was = assigneeFields(prev ?? card)
    const edited = prev !== null && prev.id === card.id && (title !== prev.title || body !== prev.body || priority !== String(prev.priority) || assignee !== was.value || sandbox !== was.sandbox || parents.join() !== prev.parents.join() || labels.join() !== (prev.labels ?? []).join() || dueOn !== (prev.due_on ?? null))
    seeded.current = card
    if (edited) return
    setTitle(card.title)
    setBody(card.body)
    setPriority(String(card.priority))
    setAssignee(assigneeFields(card).value)
    setSandbox(assigneeFields(card).sandbox)
    setParents(card.parents)
    setLabels(card.labels ?? [])
    setDueOn(card.due_on ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed])
  // Words typed for one card never show up on another; a refresh of the same card keeps them.
  const cardId = card?.id
  useEffect(() => { setNote(''); setChange('') }, [cardId])

  if (card === null) return <Drawer isOpen={false} onOpenChange={() => onClose()} label="Card">{null}</Drawer>
  const byId = new Map(cards.map(c => [c.id, c]))
  const parsedPriority = Number.parseInt(priority, 10)
  const now = assigneeFields(card)
  const dirty = title !== card.title || body !== card.body || assignee !== now.value || sandbox !== now.sandbox || String(parsedPriority) !== String(card.priority) || parents.join() !== card.parents.join() || labels.join() !== (card.labels ?? []).join() || dueOn !== (card.due_on ?? null)
  const candidates = cards.filter(c => c.id !== card.id && !parents.includes(c.id) && c.status !== 'archived')
  const agentName = (id: string | null) => (id === null ? 'Unassigned' : (agents.find(a => a.id === id)?.name ?? id))
  const ownerName = card.coding != null ? toolName(tools, card.coding.tool) : agentName(card.assignee)
  const last = lastRun(card)
  // The result block: what the last run delivered, and what you can do about it.
  const hasResult = (card.status === 'review' || card.status === 'blocked') && last !== undefined
  const files = last?.changes ?? []

  const save = async () => {
    setBusy(true)
    await onSave(card, { title: title.trim(), body, priority: Number.isFinite(parsedPriority) ? parsedPriority : 0, ...assigneeOf(assignee, sandbox), parents, ...(card.labels === undefined ? {} : { labels, due_on: dueOn }) })
    setBusy(false)
  }
  const sendBack = async () => {
    if (change.trim() === '' || onSendBack === undefined) return
    setBusy(true)
    const sent = await onSendBack(card, change.trim())
    setBusy(false)
    if (sent) {
      setChange('')
      // The result block goes away with the move; keep focus in the drawer.
      top.current?.querySelector('button')?.focus()
    }
  }
  const send = async () => {
    if (note.trim() === '') return
    setBusy(true)
    await onComment(card, note.trim())
    setNote('')
    setBusy(false)
  }

  return (
    <Drawer isOpen onOpenChange={open => { if (!open) onClose() }} label={card.title} width={460} padding={4}>
      <VStack gap={4}>
        <HStack gap={2} align="center" justify="between" ref={top}>
          <Badge label={STATUS_LABEL[card.status]} variant={toneVariant(card.status)} />
          <HStack gap={1} align="center"><IconButton label="Close" tooltip="Close" icon={<Icon icon={XMarkIcon} size="sm" />} size="sm" variant="ghost" onClick={onClose} /></HStack>
        </HStack>
        {card.needs_you === true && last !== undefined && (
          <Banner status="warning" title="Needs you" endContent={<Button label="Answer" size="sm" variant="primary" href={section(`/c/${last.session_id}`)} />} />
        )}
        {problem !== null && <Banner status="error" title={problem} endContent={onDismissProblem === undefined ? undefined : <IconButton variant="ghost" label="Dismiss" tooltip="Dismiss" icon={<Icon icon={XMarkIcon} size="sm" />} size="sm" onClick={onDismissProblem} />} />}
        {card.blocked_reason !== null && <Text color="secondary">Blocked: {card.blocked_reason}</Text>}
        {card.waiting_for != null && <Text color="secondary" role="status">Waiting for {card.waiting_for}</Text>}

        {hasResult && (
          <VStack gap={3} data-testid="card-result">
            <Heading level={3}>Result</Heading>
            {last.summary !== null && last.summary !== '' && <Markdown text={last.summary} />}
            {files.length > 0 && (
              <VStack gap={1}>
                <Text type="supporting" color="secondary">{changesLine(files)}</Text>
                {files.map(file => (
                  <HStack key={file.path} gap={2} justify="between">
                    <Text type="supporting" maxLines={1}>{file.path}</Text>
                    <Text type="supporting" color="secondary" hasTabularNumbers>+{file.added} −{file.removed}</Text>
                  </HStack>
                ))}
              </VStack>
            )}
            {last.session_id !== '' && <HStack><Link href={section(`/c/${last.session_id}`)}>Open chat</Link></HStack>}
            {onSendBack !== undefined && (
              <>
                <TextArea label="What should change?" value={change} onChange={setChange} rows={3} />
                <HStack gap={2} wrap="wrap">
                  <Button label="Send back" variant="secondary" isDisabled={change.trim() === '' || busy} isLoading={busy} onClick={() => void sendBack()} xstyle={styles.tap} />
                  {card.status === 'review' && <Button label="Done" variant="primary" isDisabled={busy} onClick={() => onMove(card, { status: 'done', needs: 'summary' })} xstyle={styles.tap} />}
                </HStack>
              </>
            )}
          </VStack>
        )}

        <VStack gap={3}>
          <TextInput label="Title" value={title} onChange={setTitle} />
          <TextArea label="Details" value={body} onChange={setBody} rows={5} />
          <HStack gap={3}>
            <TextInput label="Priority" value={priority} onChange={setPriority} width={96} />
          </HStack>
          <AssigneeFields agents={agents} tools={tools} sandboxes={sandboxes} value={assignee} sandbox={sandbox} onChange={next => { setAssignee(next.value); setSandbox(next.sandbox) }} />
          {card.labels !== undefined && <PlanningFields known={labelsOf(cards)} labels={labels} dueOn={dueOn} onLabels={setLabels} onDueOn={setDueOn} />}
          <VStack gap={2}>
            <Text weight="medium">Parents</Text>
            {parents.map(id => (
              <HStack key={id} gap={2} align="center" justify="between">
                <Text maxLines={1}>{byId.get(id)?.title ?? id}</Text>
                <IconButton label={`Remove ${byId.get(id)?.title ?? id}`} tooltip="Remove" icon={<Icon icon={XMarkIcon} size="sm" />} size="sm" variant="ghost" onClick={() => setParents(parents.filter(p => p !== id))} />
              </HStack>
            ))}
            {candidates.length > 0 && (
              <Selector
                label="Add parent"
                value={NONE}
                onChange={value => value !== null && value !== NONE && setParents([...parents, value])}
                options={[{ value: NONE, label: 'Add parent' }, ...candidates.map(c => ({ value: c.id, label: c.title }))]}
              />
            )}
          </VStack>
          <HStack gap={2}>
            <Button label="Save" variant="primary" isDisabled={!dirty || title.trim() === '' || busy || !assigneeComplete(assignee, sandbox)} isLoading={busy} onClick={() => void save()} />
          </HStack>
        </VStack>

        <HStack gap={2} wrap="wrap">
          {nextActions(card).map(status => {
            const action = dragAction(card.status, status as KanbanStatus)
            // With the result block Done sits beside Send back.
            if (status === 'done' && hasResult && onSendBack !== undefined) return null
            return action && <Button key={status} label={ACTION_LABEL[status] ?? STATUS_LABEL[status]} size="sm" variant="secondary" onClick={() => onMove(card, action)} />
          })}
          {(card.status === 'triage' || card.status === 'archived') && <Button label="Delete" size="sm" variant="destructive" onClick={() => void onDelete(card)} />}
        </HStack>

        <Divider />
        <VStack gap={2}>
          <Heading level={3}>Runs</Heading>
          {card.runs.length === 0 && <Text color="secondary">No runs yet</Text>}
          {[...card.runs].reverse().map(run => (
            <VStack key={run.id} gap={1}>
              <HStack gap={2} align="center" justify="between">
                <Text>{run.coding === undefined ? ownerName : toolName(tools, run.coding.tool)} · {run.outcome}</Text>
                {run.session_id !== '' && !(hasResult && run === last) && <Link href={section(`/c/${run.session_id}`)}>Open chat</Link>}
              </HStack>
              <Timestamp value={run.started_at * 1000} format="date_time" type="supporting" />
              {run.summary !== null && !(hasResult && run === last) && <Text type="supporting" color="secondary">{run.summary}</Text>}
            </VStack>
          ))}
        </VStack>

        <Divider />
        <VStack gap={2}>
          <Heading level={3}>Comments</Heading>
          {card.comments.map(c => (
            <VStack key={c.id} gap={0.5}>
              <Text type="supporting" color="secondary">{c.author === 'agent' ? agentName(card.assignee) : 'You'}</Text>
              <Text>{c.text}</Text>
            </VStack>
          ))}
          <TextArea label="Comment" isLabelHidden value={note} onChange={setNote} rows={2} placeholder="Add a comment" />
          <HStack><Button label="Comment" size="sm" isDisabled={note.trim() === '' || busy} onClick={() => void send()} /></HStack>
        </VStack>
      </VStack>
    </Drawer>
  )
}

/** The badge colour for a status, from its column's tone. */
function toneVariant(status: KanbanStatus): 'neutral' | 'info' | 'success' | 'warning' | 'error' {
  const tone = COLUMNS.find(c => c.status === status)?.tone ?? 'neutral'
  return tone === 'danger' ? 'error' : tone
}

/** Button words for a status action, where the column name would read oddly. */
const ACTION_LABEL: Partial<Record<KanbanStatus, string>> = {
  ready: 'Ready', todo: 'To do', done: 'Done', blocked: 'Block', archived: 'Archive',
}
