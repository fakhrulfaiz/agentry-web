/**
 * The board's columns and the moves it offers. Mirrors the API's state machine (`moveCard`): `running`
 * is never a target (only the dispatcher starts a card), `done` needs a summary, `blocked` a reason,
 * `scheduled` a time. The API stays the authority; a refused move comes back as a 409 the page shows.
 */
import type { KanbanCard, KanbanStatus } from '@/api/types'

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export interface Column {
  status: Exclude<KanbanStatus, 'archived'>
  label: string
  tone: Tone
}

/** Always-visible lanes in canonical order. */
export const COLUMNS: readonly Column[] = [
  { status: 'triage', label: 'Triage', tone: 'neutral' },
  { status: 'todo', label: 'To do', tone: 'neutral' },
  { status: 'scheduled', label: 'Scheduled', tone: 'info' },
  { status: 'ready', label: 'Ready', tone: 'info' },
  { status: 'running', label: 'In progress', tone: 'warning' },
  { status: 'blocked', label: 'Blocked', tone: 'danger' },
  { status: 'review', label: 'Review', tone: 'warning' },
  { status: 'done', label: 'Done', tone: 'success' },
]

export const STATUS_LABEL: Record<KanbanStatus, string> = {
  triage: 'Triage', todo: 'To do', scheduled: 'Scheduled', ready: 'Ready', running: 'In progress',
  blocked: 'Blocked', review: 'Review', done: 'Done', archived: 'Archived',
}

export interface DragAction {
  status: KanbanStatus
  /** The move needs this extra input from the user first. */
  needs?: 'summary' | 'reason' | 'time'
}

/** The move that puts a card from `from` into `to`, or `undefined` when the board refuses it. */
export function dragAction(from: KanbanStatus, to: KanbanStatus): DragAction | undefined {
  if (from === to || to === 'running') return undefined
  if (to === 'done') return { status: 'done', needs: 'summary' }
  if (to === 'blocked') return { status: 'blocked', needs: 'reason' }
  if (to === 'scheduled') return { status: 'scheduled', needs: 'time' }
  return { status: to }
}

/** Cards by column: highest priority first, then oldest; an unknown status counts as to do. */
export function bucketCards(cards: readonly KanbanCard[]): Record<Column['status'], KanbanCard[]> {
  const buckets = Object.fromEntries(COLUMNS.map(c => [c.status, [] as KanbanCard[]])) as Record<Column['status'], KanbanCard[]>
  for (const card of cards) {
    if (card.status === 'archived') continue
    const key = (card.status in buckets ? card.status : 'todo') as Column['status']
    buckets[key].push(card)
  }
  for (const list of Object.values(buckets)) list.sort((a, b) => b.priority - a.priority || a.created_at - b.created_at)
  return buckets
}

/** The statuses a card's action buttons move it to, in order. */
export function nextActions(card: Pick<KanbanCard, 'status'>): KanbanStatus[] {
  switch (card.status) {
    case 'triage': return ['todo', 'archived']
    case 'todo': return ['ready', 'archived']
    case 'scheduled': return ['ready', 'archived']
    case 'ready': return ['blocked', 'archived']
    case 'running': return ['blocked', 'ready']
    case 'blocked': return ['ready', 'archived']
    case 'review': return ['done', 'ready', 'archived']
    case 'done': return ['todo', 'archived']
    case 'archived': return ['todo']
  }
}
