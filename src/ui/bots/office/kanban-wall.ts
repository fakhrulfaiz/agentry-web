/**
 * The Kanban wall: which cards it shows in which column, how it is drawn, which card a point on it hits, and
 * the walks a bot makes when a card changes hands. Pure, so it is tested without a scene.
 */
import type { KanbanCard, KanbanStatus } from '@/api/types'
import { HUES, type HueName } from '@/ui/brand/palette'

export interface WallColumnDef {
  id: 'todo' | 'ready' | 'running' | 'blocked' | 'review' | 'done'
  label: string
  statuses: readonly KanbanStatus[]
}

/** Ready has its own column, so a move from To do shows; an unknown status counts as to do. */
export const WALL_COLUMNS: readonly WallColumnDef[] = [
  { id: 'todo', label: 'To do', statuses: ['triage', 'todo', 'scheduled'] },
  { id: 'ready', label: 'Ready', statuses: ['ready'] },
  { id: 'running', label: 'In progress', statuses: ['running'] },
  { id: 'blocked', label: 'Blocked', statuses: ['blocked'] },
  { id: 'review', label: 'Review', statuses: ['review'] },
  { id: 'done', label: 'Done', statuses: ['done'] },
]

const ACCENT: Record<WallColumnDef['id'], HueName> = { todo: 'blue', ready: 'teal', running: 'amber', blocked: 'red', review: 'violet', done: 'green' }

export interface WallCard {
  id: string
  title: string
  hue: HueName | null
  /** Its chat waits for you. */
  isWaiting: boolean
}

export interface WallColumn {
  id: string
  label: string
  /** All the cards in the column; `cards` holds only the first few. */
  count: number
  cards: WallCard[]
}

export const WALL_W = 2080
export const WALL_H = 640
/** Cards the wall shows per column. */
export const SHOWN_PER_COLUMN = 5

const PAD = 24
const GAP = 16
const HEAD = 64
const CARD_H = 90
const CARD_GAP = 10
const COLUMN_W = (WALL_W - PAD * 2 - GAP * (WALL_COLUMNS.length - 1)) / WALL_COLUMNS.length

/** Where a card sits on the wall, in canvas pixels. The drawing and the click test both use this. */
export function cardRect(column: number, index: number): { x: number; y: number; w: number; h: number } {
  return { x: PAD + column * (COLUMN_W + GAP), y: PAD + HEAD + 12 + index * (CARD_H + CARD_GAP), w: COLUMN_W, h: CARD_H }
}

const columnOf = (status: KanbanStatus): WallColumnDef['id'] | null => {
  if (status === 'archived') return null
  return WALL_COLUMNS.find((c) => c.statuses.includes(status))?.id ?? 'todo'
}

/** The cards by wall column: highest priority first, then oldest. Archived cards are left out. */
export function groupCards(cards: readonly KanbanCard[]): { id: WallColumnDef['id']; label: string; cards: KanbanCard[] }[] {
  const buckets = new Map<string, KanbanCard[]>(WALL_COLUMNS.map((c) => [c.id, []]))
  for (const card of cards) {
    const id = columnOf(card.status)
    if (id !== null) buckets.get(id)!.push(card)
  }
  return WALL_COLUMNS.map((def) => ({
    id: def.id,
    label: def.label,
    cards: buckets.get(def.id)!.sort((a, b) => b.priority - a.priority || a.created_at - b.created_at),
  }))
}

/** The five columns, each with its count and its first few cards. */
export function wallColumns(cards: readonly KanbanCard[], hueOf: (botId: string) => HueName | null): WallColumn[] {
  return groupCards(cards).map((group) => ({
    id: group.id,
    label: group.label,
    count: group.cards.length,
    cards: group.cards.slice(0, SHOWN_PER_COLUMN).map((c) => ({ id: c.id, title: c.title, hue: c.assignee === null ? null : hueOf(c.assignee), isWaiting: c.needs_you === true })),
  }))
}

/** The card under a point on the wall (`u`, `v` from the top left, 0..1), or null. */
export function wallCardAt(columns: readonly WallColumn[], u: number, v: number): string | null {
  const x = u * WALL_W
  const y = v * WALL_H
  for (const [c, column] of columns.entries()) {
    for (const [i, card] of column.cards.entries()) {
      const r = cardRect(c, i)
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return card.id
    }
  }
  return null
}

const FONT = 'Inter, Arial, sans-serif'

/** `text` cut with an ellipsis so it fits `max` pixels in the current font. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let end = text.length
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > max) end--
  return `${text.slice(0, end).trimEnd()}…`
}

/** Draws the wall, 2080 × 640: a header per column with its count, then its cards. */
export function drawWall(ctx: CanvasRenderingContext2D, columns: readonly WallColumn[], isDark: boolean): void {
  const surface = isDark ? '#1b2238' : '#ffffff'
  const lane = isDark ? '#252e4a' : '#eef1f9'
  const ink = isDark ? '#e8edfb' : '#1b2130'
  const quiet = isDark ? '#9aa6c8' : '#5d6783'
  const cardFill = isDark ? '#343f63' : '#ffffff'
  const cardLine = isDark ? '#4a5782' : '#d5dbeb'
  ctx.clearRect(0, 0, WALL_W, WALL_H)
  ctx.fillStyle = surface
  ctx.fillRect(0, 0, WALL_W, WALL_H)
  ctx.textBaseline = 'middle'
  for (const [c, column] of columns.entries()) {
    const accent = HUES[ACCENT[column.id as WallColumnDef['id']] ?? 'blue']
    const x = PAD + c * (COLUMN_W + GAP)
    ctx.fillStyle = lane
    ctx.fillRect(x, PAD, COLUMN_W, WALL_H - PAD * 2)
    ctx.fillStyle = accent
    ctx.fillRect(x, PAD, COLUMN_W, 8)
    ctx.fillStyle = ink
    ctx.font = `700 36px ${FONT}`
    ctx.textAlign = 'left'
    ctx.fillText(column.label, x + 18, PAD + 40, COLUMN_W - 110)
    ctx.fillStyle = quiet
    ctx.font = `600 34px ${FONT}`
    ctx.textAlign = 'right'
    ctx.fillText(String(column.count), x + COLUMN_W - 18, PAD + 40)
    for (const [i, card] of column.cards.entries()) {
      const r = cardRect(c, i)
      ctx.fillStyle = cardFill
      ctx.fillRect(r.x, r.y, r.w, r.h)
      ctx.strokeStyle = cardLine
      ctx.lineWidth = 2
      ctx.strokeRect(r.x, r.y, r.w, r.h)
      if (card.isWaiting) {
        ctx.strokeStyle = HUES.amber
        ctx.lineWidth = 10
        ctx.strokeRect(r.x + 5, r.y + 5, r.w - 10, r.h - 10)
      }
      ctx.fillStyle = card.hue === null ? quiet : HUES[card.hue]
      ctx.fillRect(r.x, r.y, 14, r.h)
      ctx.fillStyle = ink
      ctx.font = `600 30px ${FONT}`
      ctx.textAlign = 'left'
      ctx.fillText(fit(ctx, card.title, r.w - 14 - 36), r.x + 14 + 18, r.y + (card.isWaiting ? 30 : r.h / 2), r.w - 14 - 36)
      if (card.isWaiting) {
        ctx.fillStyle = HUES.amber
        ctx.font = `700 26px ${FONT}`
        ctx.fillText('Needs you', r.x + 14 + 18, r.y + 66)
      }
    }
  }
}

/** The title of the card each bot is working on now. */
export function runningCards(cards: readonly KanbanCard[]): Map<string, string> {
  return new Map(cards.flatMap((c) => (c.status === 'running' && c.assignee !== null ? [[c.assignee, c.title] as const] : [])))
}

/** What the bot's panel shows of its board work: the card it is on, else the last one it ran. */
export function botCard(cards: readonly KanbanCard[], botId: string): { title: string; sessionId: string; status: KanbanStatus; summary: string | null } | undefined {
  const ran = cards.filter((c) => c.assignee === botId && (c.runs.at(-1)?.session_id ?? '') !== '')
  const card = ran.find((c) => c.status === 'running') ?? ran.sort((a, b) => b.updated_at - a.updated_at)[0]
  const run = card?.runs.at(-1)
  return card && run ? { title: card.title, sessionId: run.session_id, status: card.status, summary: run.summary } : undefined
}

export interface CardWalk {
  botId: string
  cardId: string
  kind: 'take' | 'review' | 'return'
}

/**
 * The walks the change from `before` to `after` causes. Into running: that bot takes the card. Out of running
 * to review: it carries the card to the Review tray; to anything else (or gone): it puts it back on the wall.
 * A running card that changed bot is put back by the old one and taken by the new one. Drops come before takes.
 * Nothing before the first look: a card already running is simply in the bot's hands.
 */
export function cardWalks(before: readonly KanbanCard[] | null, after: readonly KanbanCard[]): CardWalk[] {
  if (before === null) return []
  const was = new Map(before.map((c) => [c.id, c]))
  const now = new Map(after.map((c) => [c.id, c]))
  const drops: CardWalk[] = []
  const takes: CardWalk[] = []
  for (const old of before) {
    if (old.status !== 'running' || old.assignee === null) continue
    const next = now.get(old.id)
    if (next?.status === 'running' && next.assignee === old.assignee) continue
    drops.push({ botId: old.assignee, cardId: old.id, kind: next?.status === 'review' && next.assignee === old.assignee ? 'review' : 'return' })
  }
  for (const next of after) {
    if (next.status !== 'running' || next.assignee === null) continue
    const old = was.get(next.id)
    if (old?.status === 'running' && old.assignee === next.assignee) continue
    takes.push({ botId: next.assignee, cardId: next.id, kind: 'take' })
  }
  // A run that started and ended between two looks is still walked: take it, then bring it back.
  const quick: CardWalk[] = []
  for (const next of after) {
    const old = was.get(next.id)
    const run = next.runs.at(-1)?.id
    if (!old || next.assignee === null || run === undefined || old.status === 'running' || next.status === 'running' || run === old.runs.at(-1)?.id) continue
    quick.push({ botId: next.assignee, cardId: next.id, kind: 'take' }, { botId: next.assignee, cardId: next.id, kind: next.status === 'review' ? 'review' : 'return' })
  }
  return [...drops, ...takes, ...quick]
}
