'use client'

/** The board's two small forms: a new card, and the input a move needs (summary, reason or time); and the fields they share with the drawer. */
import type { ISODateString } from '@astryxdesign/core/Calendar'
import { DateInput } from '@astryxdesign/core/DateInput'
import { DateTimeInput, type ISODateTimeString } from '@astryxdesign/core/DateTimeInput'
import { Selector } from '@astryxdesign/core/Selector'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { Tokenizer } from '@astryxdesign/core/Tokenizer'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useRef, useState } from 'react'
import type { KanbanCard, KanbanCoding, OAIAgent, SandboxEnvironment } from '@/api/types'
import type { CodingTool } from '@/coding/tools'
import { assigneeOptions, suggestedSummary, toolOfValue } from '@/kanban/coding'
import type { DragAction } from '@/kanban/columns'
import { MAX_LABEL_LENGTH, MAX_LABELS, labelColor } from '@/kanban/planning'
import { environmentName } from '@/ui/sandboxes/format'
import { FormDialog } from '@/ui/shared/FormDialog'

const NONE = ''

/** What a card gets from the Assignee field: an agent, or a coding tool with its sandbox, or nobody. */
export function assigneeOf(value: string, sandbox: string): { assignee: string | null; coding: KanbanCoding | null } {
  const tool = toolOfValue(value)
  if (tool !== null) return { assignee: null, coding: { tool, environment_id: sandbox } }
  return { assignee: value === NONE ? null : value, coding: null }
}

/** Whether the Assignee field is complete: a coding tool needs its sandbox. */
export function assigneeComplete(value: string, sandbox: string): boolean {
  return toolOfValue(value) === null || sandbox !== NONE
}

/** Assignee (agents, then coding tools) and, for a tool, the Sandbox it runs in. */
export function AssigneeFields({ agents, tools, sandboxes, value, sandbox, onChange }: {
  agents: readonly OAIAgent[]
  /** Empty where coding tools are not offered (Bot mode's board). */
  tools: readonly CodingTool[]
  sandboxes: readonly SandboxEnvironment[]
  value: string
  sandbox: string
  onChange(next: { value: string; sandbox: string }): void
}) {
  const tool = toolOfValue(value)
  return (
    <>
      <Selector label="Assignee" value={value} onChange={next => onChange({ value: next ?? NONE, sandbox })} options={assigneeOptions(agents, tools, value)} />
      {tool !== null && (
        <Selector
          label="Sandbox"
          placeholder="Pick a sandbox"
          value={sandbox === NONE ? undefined : sandbox}
          onChange={next => onChange({ value, sandbox: next ?? NONE })}
          options={[
            ...sandboxes.map(env => ({ value: env.id, label: environmentName(env) })),
            ...(sandbox !== NONE && !sandboxes.some(env => env.id === sandbox) ? [{ value: sandbox, label: 'Removed sandbox' }] : []),
          ]}
        />
      )}
    </>
  )
}

const labelItem = (label: string) => ({ id: label.toLowerCase(), label })

/** Labels (those on the board are offered, a new word makes one) and the due day. */
export function PlanningFields({ known, labels, dueOn, onLabels, onDueOn }: {
  /** Labels already on the board. */
  known: readonly string[]
  labels: readonly string[]
  dueOn: string | null
  onLabels(next: string[]): void
  onDueOn(next: string | null): void
}) {
  const items = known.map(labelItem)
  return (
    <>
      <Tokenizer
        label="Labels"
        placeholder={labels.length === 0 ? 'Add a label' : undefined}
        searchSource={{ search: (query: string) => items.filter(item => item.id.includes(query.trim().toLowerCase())), bootstrap: () => items }}
        value={labels.map(labelItem)}
        onChange={next => {
          const words = next.map(item => item.label.trim().replace(/\s+/gu, ' ').slice(0, MAX_LABEL_LENGTH)).filter(Boolean)
          onLabels(words.filter((word, index) => words.findIndex(other => other.toLowerCase() === word.toLowerCase()) === index))
        }}
        renderToken={(item, onRemove) => <Token label={item.label} color={labelColor(item.label)} size="sm" onRemove={onRemove} />}
        hasCreate
        hasEntriesOnFocus={items.length > 0}
        maxEntries={MAX_LABELS}
      />
      <DateInput label="Due" hasClear value={(dueOn ?? undefined) as ISODateString | undefined} onChange={value => onDueOn(value ?? null)} />
    </>
  )
}

const NO_LABELS: readonly string[] = []

export function NewCardDialog({ knownLabels = NO_LABELS, isOpen, assignee: initialAssignee = NONE, agents, tools = [], sandboxes = [], isAssigneeRequired = false, onClose, onCreate }: {
  /** Labels already on the board, to pick from. */
  knownLabels?: readonly string[]
  isOpen: boolean
  /** The Assignee choice the form opens with (an agent id); nobody when left out. */
  assignee?: string
  agents: readonly OAIAgent[]
  /** Coding tools to give the card to; leave out where they are not offered. */
  tools?: readonly CodingTool[]
  sandboxes?: readonly SandboxEnvironment[]
  /** The board holds only assigned cards, so a new one needs an assignee. */
  isAssigneeRequired?: boolean
  onClose(): void
  onCreate(input: { title: string; body: string; assignee: string | null; coding: KanbanCoding | null; labels: string[]; due_on: string | null; status: 'triage' | 'todo' | 'ready' }): Promise<boolean>
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [labels, setLabels] = useState<string[]>([])
  const [dueOn, setDueOn] = useState<string | null>(null)
  const [assignee, setAssignee] = useState(initialAssignee)
  // Opened for a given assignee (a bot's "Give a card"), the choice starts there whatever was picked before.
  // A later plain New card does not keep that bot.
  const wasGiven = useRef(initialAssignee !== NONE)
  useEffect(() => {
    if (!isOpen) return
    if (initialAssignee !== NONE) setAssignee(initialAssignee)
    else if (wasGiven.current) setAssignee(NONE)
    wasGiven.current = initialAssignee !== NONE
  }, [isOpen, initialAssignee])
  const [sandbox, setSandbox] = useState(NONE)
  const [status, setStatus] = useState<'triage' | 'todo' | 'ready'>('todo')
  const complete = assigneeComplete(assignee, sandbox)
  // A coding card is Ready only once it has its sandbox.
  const readyOff = !complete
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    const ok = await onCreate({ title: title.trim(), body, ...assigneeOf(assignee, sandbox), labels, due_on: dueOn, status })
    setBusy(false)
    if (ok) { setTitle(''); setBody(''); setLabels([]); setDueOn(null); setAssignee(NONE); setSandbox(NONE); setStatus('todo'); onClose() }
  }
  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      title="New card"
      action={{ label: 'Create', variant: 'primary', isLoading: busy, isDisabled: title.trim() === '' || (isAssigneeRequired && assignee === NONE) || !complete || (status === 'ready' && readyOff) }}
      isBusy={busy}
      onSubmit={event => { event.preventDefault(); void submit() }}
    >
      <VStack gap={3}>
        <TextInput label="Title" value={title} onChange={setTitle} />
        <TextArea label="Details" value={body} onChange={setBody} rows={4} />
        <AssigneeFields agents={agents} tools={tools} sandboxes={sandboxes} value={assignee} sandbox={sandbox} onChange={next => { setAssignee(next.value); setSandbox(next.sandbox); if (!assigneeComplete(next.value, next.sandbox) && status === 'ready') setStatus('todo') }} />
        <PlanningFields known={knownLabels} labels={labels} dueOn={dueOn} onLabels={setLabels} onDueOn={setDueOn} />
        <Selector
          label="Start in"
          value={status}
          onChange={value => value !== null && setStatus(value as typeof status)}
          options={[{ value: 'todo', label: 'To do' }, { value: 'ready', label: 'Ready', disabled: readyOff, ...(readyOff ? { description: 'Pick a sandbox first' } : {}) }, { value: 'triage', label: 'Triage' }]}
        />
      </VStack>
    </FormDialog>
  )
}

const NEEDS: Record<NonNullable<DragAction['needs']>, { title: string; label: string; action: string }> = {
  summary: { title: 'Mark done', label: 'Summary of what was delivered', action: 'Mark done' },
  reason: { title: 'Block card', label: 'Reason', action: 'Block' },
  time: { title: 'Schedule card', label: 'Run at', action: 'Schedule' },
}

interface MoveFormProps {
  card: KanbanCard
  needs: NonNullable<DragAction['needs']>
  onClose(): void
  /** Resolves true when the move was made; a refused move keeps the dialog and what was typed. */
  onSubmit(extra: { summary?: string; reason?: string; at?: number }): Promise<boolean>
}

/** Asks for the summary, reason or time a move needs, then calls `onSubmit` with the move's extra fields. */
export function MoveDialog({ card, move, ...rest }: Pick<MoveFormProps, 'onClose' | 'onSubmit'> & { card: KanbanCard | null; move: DragAction | null }) {
  const needs = move?.needs
  if (card === null || needs === undefined) return null
  // Keyed: what was typed for one card or move never shows up in another.
  return <MoveForm key={`${card.id}:${needs}`} card={card} needs={needs} {...rest} />
}

function MoveForm({ card, needs, onClose, onSubmit }: MoveFormProps) {
  // Done starts with the last answer's first paragraph (coding cards); the owner edits it.
  const [text, setText] = useState(needs === 'summary' ? suggestedSummary(card) : '')
  const [busy, setBusy] = useState(false)
  const copy = NEEDS[needs]
  const at = needs === 'time' ? Math.floor(new Date(text).getTime() / 1000) : 0
  const invalid = needs === 'time' ? !Number.isFinite(at) || at <= 0 : needs === 'reason' && text.trim() === ''
  const submit = async () => {
    setBusy(true)
    const ok = await onSubmit(needs === 'summary' ? { summary: text.trim() } : needs === 'reason' ? { reason: text.trim() } : { at })
    setBusy(false)
    if (ok) setText('')
  }
  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title={copy.title}
      subtitle={card.title}
      action={{ label: copy.action, variant: needs === 'reason' ? 'destructive' : 'primary', isLoading: busy, isDisabled: invalid }}
      isBusy={busy}
      onSubmit={event => { event.preventDefault(); void submit() }}
    >
      {needs === 'time'
        ? <DateTimeInput label={copy.label} value={text === '' ? undefined : text as ISODateTimeString} onChange={value => setText(value ?? '')} />
        : <TextArea label={copy.label} value={text} onChange={setText} rows={3} />}
    </FormDialog>
  )
}
