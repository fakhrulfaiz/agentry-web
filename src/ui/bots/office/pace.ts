/**
 * The Office shows the board at a walking pace: a card waits a moment in Ready and stays on a bot's desk long
 * enough to see, however fast the real run was. Only the Office's scene reads this; the work is never held up.
 * Pure, so it is tested without a scene.
 */
import type { KanbanCard, KanbanStatus } from '@/api/types'

/** How long a status stays on show before the next one. */
export const HOLD_MS: Partial<Record<KanbanStatus, number>> = { ready: 4_000, running: 25_000 }

interface Shown {
  status: KanbanStatus
  since: number
  /** The latest run already played at a desk. */
  seenRun: string | undefined
}

export interface Paced {
  /** The board's cards, with the status the Office shows. */
  cards: KanbanCard[]
  shown: ReadonlyMap<string, Shown>
  real: readonly KanbanCard[]
}

/** The next look at the board. Returns `before` itself while nothing on show changes. */
export function paceCards(before: Paced | null, real: readonly KanbanCard[], now: number): Paced {
  const shown = new Map<string, Shown>()
  let changed = before === null || before.real !== real
  const cards = real.map((card) => {
    const run = card.runs.at(-1)?.id
    const prev = before?.shown.get(card.id)
    let next: Shown
    if (before === null) {
      next = { status: card.status, since: 0, seenRun: run }
    } else if (card.needs_you === true || card.status === 'blocked') {
      // Something for you is never held back.
      next = prev?.status === card.status ? prev : { status: card.status, since: now, seenRun: run }
    } else if (prev === undefined) {
      next = { status: card.status === 'running' ? 'ready' : card.status, since: now, seenRun: undefined }
    } else {
      let status = card.status
      // A run not played yet goes by way of Ready and the desk, whatever the board says by now.
      const isUnplayed = status === 'running' || run !== prev.seenRun
      if (isUnplayed && prev.status !== 'running') status = prev.status === 'ready' ? 'running' : 'ready'
      if (status === prev.status || now - prev.since < (HOLD_MS[prev.status] ?? 0)) next = prev
      else next = { status, since: now, seenRun: status === 'running' ? run : prev.seenRun }
    }
    shown.set(card.id, next)
    if (next !== prev) changed = true
    return next.status === card.status ? card : { ...card, status: next.status }
  })
  return changed ? { cards, shown, real } : before!
}
