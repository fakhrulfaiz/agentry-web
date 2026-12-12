'use client'

/** The board's two small forms: a new card, and the input a move needs (summary, reason or time). */
import { DateTimeInput, type ISODateTimeString } from '@astryxdesign/core/DateTimeInput'
import { Selector } from '@astryxdesign/core/Selector'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import type { KanbanCard, OAIAgent } from '@/api/types'
import type { DragAction } from '@/kanban/columns'
import { FormDialog } from '@/ui/shared/FormDialog'

const NONE = ''

/** Options for an agent picker, with an empty "Unassigned" first. */
export function agentOptions(agents: readonly OAIAgent[]): { value: string; label: string }[] {
  return [{ value: NONE, label: 'Unassigned' }, ...agents.map(a => ({ value: a.id, label: a.name ?? a.id }))]
}

export function NewCardDialog({ isOpen, agents, isAssigneeRequired = false, onClose, onCreate }: {
  isOpen: boolean
  agents: readonly OAIAgent[]
  /** The board holds only assigned cards, so a new one needs an assignee. */
  isAssigneeRequired?: boolean
  onClose(): void
  onCreate(input: { title: string; body: string; assignee: string | null; status: 'triage' | 'todo' | 'ready' }): Promise<boolean>
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [assignee, setAssignee] = useState(NONE)
  const [status, setStatus] = useState<'triage' | 'todo' | 'ready'>('todo')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    const ok = await onCreate({ title: title.trim(), body, assignee: assignee === NONE ? null : assignee, status })
    setBusy(false)
    if (ok) { setTitle(''); setBody(''); setAssignee(NONE); setStatus('todo'); onClose() }
  }
  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      title="New card"
      action={{ label: 'Create', variant: 'primary', isLoading: busy, isDisabled: title.trim() === '' || (isAssigneeRequired && assignee === NONE) }}
      isBusy={busy}
      onSubmit={event => { event.preventDefault(); void submit() }}
    >
      <VStack gap={3}>
        <TextInput label="Title" value={title} onChange={setTitle} />
        <TextArea label="Details" value={body} onChange={setBody} rows={4} />
        <Selector label="Agent" value={assignee} onChange={value => setAssignee(value ?? NONE)} options={agentOptions(agents)} />
        <Selector
          label="Start in"
          value={status}
          onChange={value => value !== null && setStatus(value as typeof status)}
          options={[{ value: 'todo', label: 'To do' }, { value: 'ready', label: 'Ready' }, { value: 'triage', label: 'Triage' }]}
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
  const [text, setText] = useState('')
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
