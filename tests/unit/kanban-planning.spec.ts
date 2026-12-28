import { describe, expect, it } from 'vitest'
import type { KanbanCard } from '@/api/types'
import { byUrgency, dueWords, labelsOf, matchesSearch } from '@/kanban/planning'

const card = (over: Partial<KanbanCard>): KanbanCard => ({ id: 'a', title: 'Fix login', body: 'The cookie expires', priority: 0, status: 'todo', assignee: null, parents: [], comments: [], runs: [], blocked_reason: null, scheduled_at: null, failures: 0, revision: 1, created_at: 1, updated_at: 1, ...over })

describe('Kanban planning', () => {
  it('says when a card is due in this person\'s days, and not once it is done', () => {
    const now = new Date(2026, 11, 31, 23, 30)
    expect(dueWords(card({ due_on: '2026-12-31' }), now)).toEqual({ text: 'Due today', isLate: false })
    expect(dueWords(card({ due_on: '2027-01-01' }), now)).toEqual({ text: 'Due tomorrow', isLate: false })
    expect(dueWords(card({ due_on: '2026-12-30' }), now)?.isLate).toBe(true)
    expect(dueWords(card({ due_on: '2026-12-30', status: 'done' }), now)).toBeNull()
    expect(dueWords(card({}), now)).toBeNull()
  })

  it('finds cards by every word, wherever it is, and also cards of an older API', () => {
    const one = card({ labels: ['Bug'] })
    expect(matchesSearch(one, 'BUG cookie')).toBe(true)
    expect(matchesSearch(one, 'bug missing')).toBe(false)
    expect(matchesSearch(card({}), ' ')).toBe(true)
    expect(labelsOf([one, card({ labels: ['bug', 'App'] }), card({})])).toEqual(['App', 'Bug'])
  })

  it('puts the earlier day first between cards of one priority', () => {
    const cards = [card({ id: 'none' }), card({ id: 'soon', due_on: '2027-01-01', created_at: 5 }), card({ id: 'high', priority: 2, created_at: 9 })]
    expect(cards.sort(byUrgency).map(c => c.id)).toEqual(['high', 'soon', 'none'])
  })
})
