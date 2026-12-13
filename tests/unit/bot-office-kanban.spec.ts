import { describe, expect, it } from 'vitest'
import type { KanbanCard, KanbanStatus } from '@/api/types'
import { BOARD_SPOT, TRAY_SPOT } from '@/ui/bots/office/decor-layout'
import {
  cardRect,
  cardWalks,
  drawWall,
  SHOWN_PER_COLUMN,
  wallCardAt,
  wallColumns, botCard,
  WALL_H,
  WALL_W,
} from '@/ui/bots/office/kanban-wall'
import { createBotSim, sendOnErrand, stepBotSim } from '@/ui/bots/office/sim'

let n = 0
const card = (status: string, extra: Partial<KanbanCard> = {}): KanbanCard => ({
  id: `c${++n}`,
  title: `Card ${n}`,
  body: '',
  priority: 0,
  status: status as KanbanStatus,
  assignee: 'bot-a',
  parents: [],
  comments: [],
  runs: [],
  blocked_reason: null,
  scheduled_at: null,
  failures: 0,
  revision: 1,
  created_at: n,
  updated_at: n,
  ...extra,
})
const hue = () => 'blue' as const

describe('botCard', () => {
  const run = (id: string, summary: string | null) => [{ id, session_id: `sess_${id}`, started_at: 1, ended_at: null, outcome: 'running' as const, summary }]

  it('is the running card, else the latest one that ran', () => {
    const old = card('done', { assignee: 'a', runs: run('old', 'first'), updated_at: 1 })
    const late = card('done', { assignee: 'a', runs: run('late', 'second'), updated_at: 2 })
    const busy = card('running', { assignee: 'a', runs: run('now', null), updated_at: 0 })
    expect(botCard([old, busy, late], 'a')).toMatchObject({ sessionId: 'sess_now', status: 'running' })
    expect(botCard([old, late], 'a')).toMatchObject({ sessionId: 'sess_late', summary: 'second' })
    expect(botCard([old], 'b')).toBeUndefined()
  })
})

describe('wallColumns', () => {
  it('keeps Ready in its own column, so a move from To do shows; an unknown status counts as To do', () => {
    const columns = wallColumns([card('triage'), card('ready'), card('scheduled'), card('mystery'), card('running'), card('archived')], hue)
    expect(columns.map((c) => [c.id, c.count])).toEqual([['todo', 3], ['ready', 1], ['running', 1], ['blocked', 0], ['review', 0], ['done', 0]])
  })

  it('flags the card that waits for you', () => {
    const columns = wallColumns([card('running', { needs_you: true }), card('running')], hue)
    expect(columns.find((c) => c.id === 'running')!.cards.map((c) => c.isWaiting)).toEqual([true, false])
  })

  it('shows at most five cards per column and keeps the full count', () => {
    const cards = Array.from({ length: 8 }, () => card('todo'))
    const [todo] = wallColumns(cards, hue)
    expect(todo!.cards).toHaveLength(SHOWN_PER_COLUMN)
    expect(todo!.count).toBe(8)
  })

  it('puts the highest priority first, then the oldest', () => {
    const low = card('todo', { priority: 0 })
    const high = card('todo', { priority: 5 })
    const old = card('todo', { priority: 0, created_at: 0 })
    expect(wallColumns([low, high, old], hue)[0]!.cards.map((c) => c.id)).toEqual([high.id, old.id, low.id])
  })
})

describe('wall hit test and drawing', () => {
  const columns = wallColumns([card('todo'), card('todo'), card('review'), card('done')], hue)

  it('finds the card under a point using the same rectangles as the drawing', () => {
    for (const [c, column] of columns.entries()) {
      for (const [i, wallCard] of column.cards.entries()) {
        const r = cardRect(c, i)
        expect(wallCardAt(columns, (r.x + 2) / WALL_W, (r.y + 2) / WALL_H)).toBe(wallCard.id)
        expect(wallCardAt(columns, (r.x + r.w - 2) / WALL_W, (r.y + r.h - 2) / WALL_H)).toBe(wallCard.id)
      }
    }
  })

  it('finds nothing between cards, in a header or on an empty column', () => {
    const r = cardRect(0, 0)
    expect(wallCardAt(columns, (r.x + 5) / WALL_W, (r.y - 5) / WALL_H)).toBeNull()
    expect(wallCardAt(columns, 0.5, 0.05)).toBeNull()
    const blocked = cardRect(2, 0)
    expect(wallCardAt(columns, (blocked.x + 10) / WALL_W, (blocked.y + 10) / WALL_H)).toBeNull()
  })

  it('keeps a very long title inside its card', () => {
    const drawn: { text: string; max: number | undefined }[] = []
    const ctx = {
      measureText: (text: string) => ({ width: text.length * 20 }),
      fillText: (text: string, _x: number, _y: number, max?: number) => drawn.push({ text, max }),
      clearRect() {},
      fillRect() {},
      strokeRect() {},
    } as unknown as CanvasRenderingContext2D
    const long = wallColumns([card('todo', { title: 'x'.repeat(400) })], hue)
    drawWall(ctx, long, false)
    const title = drawn.find((d) => d.text.startsWith('xxx'))!
    expect(title.text.length).toBeLessThan(400)
    expect(title.text.endsWith('…')).toBe(true)
    expect(title.text.length * 20).toBeLessThanOrEqual(cardRect(0, 0).w)
  })
})

describe('cardWalks', () => {
  it('does nothing before the first look', () => {
    expect(cardWalks(null, [card('running')])).toEqual([])
  })

  it('has a bot take a card that starts running', () => {
    const c = card('ready')
    expect(cardWalks([c], [{ ...c, status: 'running' }])).toEqual([expect.objectContaining({ botId: 'bot-a', kind: 'take' })])
  })

  it('sends a finished card to review and any other end back to the wall', () => {
    const c = card('running')
    expect(cardWalks([c], [{ ...c, status: 'review' }])).toEqual([expect.objectContaining({ botId: 'bot-a', kind: 'review' })])
    expect(cardWalks([c], [{ ...c, status: 'blocked' }])).toEqual([expect.objectContaining({ botId: 'bot-a', kind: 'return' })])
    expect(cardWalks([c], [{ ...c, status: 'ready' }])).toEqual([expect.objectContaining({ botId: 'bot-a', kind: 'return' })])
  })

  it('puts a gone card back', () => {
    expect(cardWalks([card('running')], [])).toEqual([expect.objectContaining({ botId: 'bot-a', kind: 'return' })])
  })

  it('has the old bot put a card back and the new bot take it', () => {
    const c = card('running')
    expect(cardWalks([c], [{ ...c, assignee: 'bot-b' }])).toEqual([
      expect.objectContaining({ botId: 'bot-a', kind: 'return' }),
      expect.objectContaining({ botId: 'bot-b', kind: 'take' }),
    ])
  })

  it('does the drop before the take for a bot that finishes one card and starts the next', () => {
    const first = card('running')
    const second = card('ready')
    expect(cardWalks([first, second], [{ ...first, status: 'review' }, { ...second, status: 'running' }])).toEqual([
      expect.objectContaining({ botId: 'bot-a', kind: 'review' }),
      expect.objectContaining({ botId: 'bot-a', kind: 'take' }),
    ])
  })

  it('ignores cards nobody runs and cards that stay put', () => {
    const c = card('running')
    expect(cardWalks([c], [c])).toEqual([])
    const tool = card('running', { assignee: null })
    expect(cardWalks([tool], [])).toEqual([])
  })
})

describe('errands that carry a card', () => {
  it('does the drop, then the take, and ends seated and carrying', () => {
    const seat = { x: 600, y: 760, facing: 0 }
    const sim = createBotSim('bot-a', seat, 'desk', undefined, true)
    sendOnErrand(sim, TRAY_SPOT, 0.3, { then: 'drop', cardId: 'c1' })
    sendOnErrand(sim, BOARD_SPOT, 0.3, { then: 'take', cardId: 'c2' })
    expect(sim.errands).toHaveLength(1)
    const carrying: boolean[] = []
    for (let i = 0; i < 6000; i++) {
      stepBotSim(sim, seat, 'desk', 0.05, [])
      if (carrying.at(-1) !== sim.isCarrying) carrying.push(sim.isCarrying)
      if (sim.stroll === null && sim.path.length === 0 && sim.errands.length === 0 && i > 20) break
    }
    stepBotSim(sim, seat, 'desk', 0.05, [])
    expect(carrying).toEqual([true, false, true])
    expect(sim.isCarrying).toBe(true)
    expect(sim.anim).toBe('sit')
    expect(Math.hypot(sim.x - seat.x, sim.y - seat.y)).toBeLessThan(6)
  })
})
