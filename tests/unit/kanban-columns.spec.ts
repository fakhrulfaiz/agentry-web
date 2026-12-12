import { describe, expect, it } from 'vitest'
import type { KanbanCard } from '@/api/types'
import { COLUMNS, bucketCards, dragAction, nextActions } from '@/kanban/columns'

function card(id: string, over: Partial<KanbanCard> = {}): KanbanCard {
  return {
    id, title: id, body: '', priority: 0, status: 'todo', assignee: null, parents: [], comments: [], runs: [],
    blocked_reason: null, scheduled_at: null, failures: 0, revision: 1, created_at: 1, updated_at: 1, ...over,
  }
}

describe('dragAction', () => {
  it('refuses running as a target', () => {
    expect(dragAction('ready', 'running')).toBeUndefined()
  })
  it('asks for a reason when blocking, a summary when finishing, a time when scheduling', () => {
    expect(dragAction('ready', 'blocked')).toEqual({ status: 'blocked', needs: 'reason' })
    expect(dragAction('running', 'done')).toEqual({ status: 'done', needs: 'summary' })
    expect(dragAction('todo', 'scheduled')).toEqual({ status: 'scheduled', needs: 'time' })
  })
  it('moves plainly between the other columns and refuses a drop on the same column', () => {
    expect(dragAction('todo', 'ready')).toEqual({ status: 'ready' })
    expect(dragAction('blocked', 'ready')).toEqual({ status: 'ready' })
    expect(dragAction('review', 'todo')).toEqual({ status: 'todo' })
    expect(dragAction('todo', 'todo')).toBeUndefined()
  })
  it('does not offer archived as a column drop but allows it as an action', () => {
    expect(COLUMNS.map(c => c.status)).not.toContain('archived')
    expect(dragAction('done', 'archived')).toEqual({ status: 'archived' })
  })
})

describe('bucketCards', () => {
  it('puts each card in its column, newest priority first, and an unknown status in todo', () => {
    const cards = [card('a', { status: 'ready', priority: 1 }), card('b', { status: 'ready', priority: 5 }), card('c', { status: 'weird' as never })]
    const buckets = bucketCards(cards)
    expect(buckets.ready.map(c => c.id)).toEqual(['b', 'a'])
    expect(buckets.todo.map(c => c.id)).toEqual(['c'])
    expect(buckets.done).toEqual([])
  })
})

describe('nextActions', () => {
  it('offers the actions that fit the status', () => {
    expect(nextActions(card('a', { status: 'triage' }))).toEqual(['todo', 'archived'])
    expect(nextActions(card('a', { status: 'review' }))).toEqual(['done', 'ready', 'archived'])
    expect(nextActions(card('a', { status: 'blocked' }))).toEqual(['ready', 'archived'])
    expect(nextActions(card('a', { status: 'running' }))).toEqual(['blocked', 'ready'])
  })
})
