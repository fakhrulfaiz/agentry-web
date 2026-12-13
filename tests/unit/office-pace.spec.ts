import { describe, expect, it } from 'vitest'
import type { KanbanCard, KanbanStatus } from '@/api/types'
import { paceCards, type Paced } from '@/ui/bots/office/pace'

const card = (status: KanbanStatus, runs: string[] = [], extra: Partial<KanbanCard> = {}): KanbanCard => ({
  id: 'c', title: 'c', body: '', priority: 0, status, assignee: 'bot', parents: [], comments: [],
  runs: runs.map((id) => ({ id, session_id: 's', started_at: 1, ended_at: null, outcome: 'running', summary: null })),
  blocked_reason: null, scheduled_at: null, failures: 0, revision: 1, created_at: 1, updated_at: 1, ...extra,
})

/** The statuses shown when the board says `real` from the second look on, at these seconds. */
function seen(first: KanbanCard, real: KanbanCard, seconds: number[]): string[] {
  let paced: Paced = paceCards(null, [first], 0)
  return seconds.map((s) => {
    paced = paceCards(paced, [real], s * 1000)
    return paced.cards[0]!.status
  })
}

describe('paceCards', () => {
  it('plays a run that finished between two looks as ready, then at the desk for a while, then done', () => {
    expect(seen(card('todo'), card('done', ['r1']), [1, 3, 5, 20, 30, 31])).toEqual(['ready', 'ready', 'running', 'running', 'done', 'done'])
  })

  it('shows a card that needs you or is blocked at once', () => {
    expect(seen(card('ready'), card('running', ['r1'], { needs_you: true }), [1])).toEqual(['running'])
    expect(seen(card('running', ['r1']), card('blocked', ['r1']), [1])).toEqual(['blocked'])
  })

  it('leaves a board already running as it is, and returns the same object when nothing changes', () => {
    const paced = paceCards(null, [card('running', ['r1'])], 0)
    expect(paced.cards[0]!.status).toBe('running')
    const real = [card('running', ['r1'])]
    const next = paceCards(paced, real, 1000)
    expect(paceCards(next, real, 2000)).toBe(next)
  })
})
