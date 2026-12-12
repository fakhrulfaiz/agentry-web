'use client'

/**
 * A card's drawer: edit title, details, priority, agent and parents; the status actions; comments; and the run
 * history with a link to the chat each run worked in. Presentational: the page owns the data and the actions.
 */
import { Badge } from '@astryxdesign/core/Badge'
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
import { useEffect, useRef, useState } from 'react'
import type { KanbanCard, KanbanStatus, OAIAgent } from '@/api/types'
import { COLUMNS, STATUS_LABEL, dragAction, nextActions, type DragAction } from '@/kanban/columns'
import { agentOptions } from './CardDialogs'

const NONE = ''

export function CardDrawer({ card, cards, agents, onClose, onSave, onMove, onComment, onDelete }: {
  card: KanbanCard | null
  cards: readonly KanbanCard[]
  agents: readonly OAIAgent[]
  onClose(): void
  onSave(card: KanbanCard, patch: { title: string; body: string; priority: number; assignee: string | null; parents: string[] }): Promise<void>
  /** A move that needs input is handed to the page's dialog; a plain one runs at once. */
  onMove(card: KanbanCard, action: DragAction): void
  onComment(card: KanbanCard, text: string): Promise<void>
  onDelete(card: KanbanCard): Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [priority, setPriority] = useState('0')
  const [assignee, setAssignee] = useState(NONE)
  const [parents, setParents] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  // Re-seed the form when another card opens, or when the card changed on the server and nothing here is edited;
  // a refresh (an agent comment, the dispatcher) never wipes what is being typed.
  const seeded = useRef<KanbanCard | null>(null)
  const seed = card === null ? '' : `${card.id}:${String(card.revision)}`
  useEffect(() => {
    if (card === null) { seeded.current = null; return }
    const prev = seeded.current
    const edited = prev !== null && prev.id === card.id && (title !== prev.title || body !== prev.body || priority !== String(prev.priority) || assignee !== (prev.assignee ?? NONE) || parents.join() !== prev.parents.join())
    seeded.current = card
    if (edited) return
    setTitle(card.title)
    setBody(card.body)
    setPriority(String(card.priority))
    setAssignee(card.assignee ?? NONE)
    setParents(card.parents)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed])

  if (card === null) return <Drawer isOpen={false} onOpenChange={() => onClose()} label="Card">{null}</Drawer>
  const byId = new Map(cards.map(c => [c.id, c]))
  const parsedPriority = Number.parseInt(priority, 10)
  const dirty = title !== card.title || body !== card.body || assignee !== (card.assignee ?? NONE) || String(parsedPriority) !== String(card.priority) || parents.join() !== card.parents.join()
  const candidates = cards.filter(c => c.id !== card.id && !parents.includes(c.id) && c.status !== 'archived')
  const agentName = (id: string | null) => (id === null ? 'Unassigned' : (agents.find(a => a.id === id)?.name ?? id))

  const save = async () => {
    setBusy(true)
    await onSave(card, { title: title.trim(), body, priority: Number.isFinite(parsedPriority) ? parsedPriority : 0, assignee: assignee === NONE ? null : assignee, parents })
    setBusy(false)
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
        <HStack gap={2} align="center" justify="between">
          <Badge label={STATUS_LABEL[card.status]} variant={toneVariant(card.status)} />
          <Button label="Close" size="sm" variant="secondary" onClick={onClose} />
        </HStack>
        {card.blocked_reason !== null && <Text color="secondary">Blocked: {card.blocked_reason}</Text>}

        <VStack gap={3}>
          <TextInput label="Title" value={title} onChange={setTitle} />
          <TextArea label="Details" value={body} onChange={setBody} rows={5} />
          <HStack gap={3}>
            <Selector label="Agent" value={assignee} onChange={value => setAssignee(value ?? NONE)} options={agentOptions(agents)} />
            <TextInput label="Priority" value={priority} onChange={setPriority} width={96} />
          </HStack>
          <VStack gap={2}>
            <Text weight="medium">Parents</Text>
            {parents.map(id => (
              <HStack key={id} gap={2} align="center" justify="between">
                <Text maxLines={1}>{byId.get(id)?.title ?? id}</Text>
                <Button label={`Remove ${byId.get(id)?.title ?? id}`} size="sm" variant="secondary" onClick={() => setParents(parents.filter(p => p !== id))} />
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
            <Button label="Save" variant="primary" isDisabled={!dirty || title.trim() === '' || busy} isLoading={busy} onClick={() => void save()} />
          </HStack>
        </VStack>

        <HStack gap={2} wrap="wrap">
          {nextActions(card).map(status => {
            const action = dragAction(card.status, status as KanbanStatus)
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
                <Text>{agentName(card.assignee)} · {run.outcome}</Text>
                {run.session_id !== '' && <Link href={`/c/${run.session_id}`}>Open chat</Link>}
              </HStack>
              <Timestamp value={run.started_at * 1000} format="date_time" type="supporting" />
              {run.summary !== null && <Text type="supporting" color="secondary">{run.summary}</Text>}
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
