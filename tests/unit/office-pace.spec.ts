import { describe, expect, it } from 'vitest'
import type { KanbanCard, KanbanStatus } from '@/api/types'
import { cardWalks } from '@/ui/bots/office/kanban-wall'
import { arriveCard, paceCards } from '@/ui/bots/office/pace'
import { createBotSim, sendOnErrand, stepBotSim, type BotSeat } from '@/ui/bots/office/sim'

const card = (status: KanbanStatus, runs: string[] = [], extra: Partial<KanbanCard> = {}): KanbanCard => ({
  id: 'c', title: 'c', body: '', priority: 0, status, assignee: 'bot', parents: [], comments: [],
  runs: runs.map((id) => ({ id, session_id: 's', started_at: 1, ended_at: null, outcome: 'running', summary: null })),
  blocked_reason: null, scheduled_at: null, failures: 0, revision: 1, created_at: 1, updated_at: 1, ...extra,
})

describe('the wall follows the bot', () => {
  it('keeps a card in Ready until the bot takes it, and in progress until the bot brings it back', () => {
    let paced = paceCards(null, [card('ready')], 0)
    paced = paceCards(paced, [card('done', ['r1'])], 1000)
    expect(paced.cards[0]!.status).toBe('ready')
    paced = arriveCard(paced, 'c', 'take')
    expect(paced.cards[0]!.status).toBe('running')
    paced = paceCards(paced, paced.real, 2000)
    expect(paced.cards[0]!.status).toBe('running')
    paced = arriveCard(paced, 'c', 'drop')
    expect(paced.cards[0]!.status).toBe('done')
  })

  it('does not wait for a card that needs you, nor for ever for a bot that never arrives', () => {
    const first = paceCards(null, [card('ready')], 0)
    expect(paceCards(first, [card('running', ['r1'], { needs_you: true })], 1).cards[0]!.status).toBe('running')
    const real = [card('running', ['r1'])]
    const waiting = paceCards(first, real, 1000)
    expect(waiting.cards[0]!.status).toBe('ready')
    expect(paceCards(waiting, real, 62_000).cards[0]!.status).toBe('running')
  })

  it('walks a bot for a run that started and ended between two looks', () => {
    expect(cardWalks([card('ready')], [card('done', ['r1'])])).toEqual([
      { botId: 'bot', cardId: 'c', kind: 'take' },
      { botId: 'bot', cardId: 'c', kind: 'return' },
    ])
  })

  it('reports reaching the wall, and visits the desk before bringing a finished card back', () => {
    const seat: BotSeat = { x: 400, y: 600, facing: 0 }
    const wall: BotSeat = { x: 400, y: 150, facing: 0 }
    const sim = createBotSim('bot', seat, 'desk')
    sendOnErrand(sim, wall, 1, { then: 'take', cardId: 'c' })
    sendOnErrand(sim, wall, 1, { then: 'drop', cardId: 'c' })
    const seen: string[] = []
    let wasAtDesk = false
    for (let i = 0; i < 2000 && seen.length < 2; i++) {
      stepBotSim(sim, seat, 'desk', 0.05, [])
      if (sim.arrived) {
        seen.push(sim.arrived.then)
        sim.arrived = undefined
      }
      if (seen.length === 1 && Math.hypot(sim.x - seat.x, sim.y - seat.y) < 10) wasAtDesk = true
    }
    expect(seen).toEqual(['take', 'drop'])
    expect(wasAtDesk).toBe(true)
  })
})
