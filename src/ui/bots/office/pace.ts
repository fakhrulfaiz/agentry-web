/**
 * The Office's wall changes when a bot gets there: a card stays in Ready until the bot takes it, and in
 * progress until the bot brings it back. Only the Office's scene reads this; the work is never held up.
 * Pure, so it is tested without a scene.
 */
import type { KanbanCard, KanbanStatus } from '@/api/types'

/** A bot that never arrives (the scene is not drawn) holds nothing back for longer than this. */
export const MAX_WAIT_MS = 60_000

interface Shown {
  status: KanbanStatus
  /** The latest run a bot has taken from the wall. */
  takenRun: string | undefined
  /** Since when the board has been ahead of what is shown. */
  waitingSince: number | null
}

export interface Paced {
  /** The board's cards, with the status the Office shows. */
  cards: KanbanCard[]
  shown: ReadonlyMap<string, Shown>
  real: readonly KanbanCard[]
}

const lastRun = (card: KanbanCard) => card.runs.at(-1)?.id
const asIs = (card: KanbanCard): Shown => ({ status: card.status, takenRun: lastRun(card), waitingSince: null })
const shownAs = (card: KanbanCard, shown: Shown) => (shown.status === card.status ? card : { ...card, status: shown.status })

/** What to show for `card`, given what was shown before. */
function follow(card: KanbanCard, prev: Shown | undefined, now: number): Shown {
  // Something for you is never held back.
  if (card.needs_you === true || card.status === 'blocked') return asIs(card)
  let status: KanbanStatus
  if (prev?.status === 'running') {
    if (card.status === 'running') return prev.waitingSince === null && prev.takenRun === lastRun(card) ? prev : asIs(card)
    status = 'running'
  } else if (card.status === 'running' || (prev !== undefined && lastRun(card) !== prev.takenRun)) {
    status = 'ready'
  } else {
    return prev?.status === card.status && prev.waitingSince === null ? prev : asIs(card)
  }
  const since = prev?.waitingSince ?? now
  if (now - since >= MAX_WAIT_MS) return asIs(card)
  return prev?.status === status && prev.waitingSince === since ? prev : { status, takenRun: prev?.takenRun, waitingSince: since }
}

/** The next look at the board. Returns `before` itself while nothing changes. */
export function paceCards(before: Paced | null, real: readonly KanbanCard[], now: number): Paced {
  const shown = new Map<string, Shown>()
  let changed = before === null || before.real !== real
  const cards = real.map((card) => {
    const prev = before?.shown.get(card.id)
    const next = before === null ? asIs(card) : follow(card, prev, now)
    shown.set(card.id, next)
    if (next !== prev) changed = true
    return shownAs(card, next)
  })
  return changed ? { cards, shown, real } : before!
}

/** A bot reached the wall or the tray with `cardId`. */
export function arriveCard(before: Paced, cardId: string, kind: 'take' | 'drop'): Paced {
  const card = before.real.find((c) => c.id === cardId)
  const prev = before.shown.get(cardId)
  if (card === undefined || prev === undefined) return before
  const next: Shown = kind === 'drop' ? asIs(card) : { status: 'running', takenRun: lastRun(card), waitingSince: null }
  const shown = new Map(before.shown).set(cardId, next)
  return { real: before.real, shown, cards: before.cards.map((c) => (c.id === cardId ? shownAs(card, next) : c)) }
}
