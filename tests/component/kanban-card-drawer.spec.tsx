// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KanbanCard, OAIAgent } from '@/api/types'

const { CardDrawer } = await import('@/ui/kanban/CardDrawer')

afterEach(cleanup)

function card(id: string, over: Partial<KanbanCard> = {}): KanbanCard {
  return {
    id, title: id, body: '', priority: 0, status: 'review', assignee: 'agent_a', parents: [], comments: [], runs: [],
    blocked_reason: null, scheduled_at: null, failures: 0, revision: 1, created_at: 1, updated_at: 1, ...over,
  }
}
const agents = [{ id: 'agent_a', name: 'Builder' } as OAIAgent]

function open(over: Partial<KanbanCard> = {}, handlers: Partial<Parameters<typeof CardDrawer>[0]> = {}) {
  const parent = card('Schema', { status: 'done' })
  const target = card('API', {
    parents: ['Schema'],
    comments: [{ id: 'c1', author: 'user', text: 'use REST', created_at: 1 }],
    runs: [{ id: 'r1', session_id: 'sess_9', started_at: 1, ended_at: 2, outcome: 'review', summary: 'drafted the routes' }],
    ...over,
  })
  const props = { card: target, cards: [parent, target], agents, onClose: vi.fn(), onSave: vi.fn(), onMove: vi.fn(), onComment: vi.fn(async () => undefined), onDelete: vi.fn(), ...handlers }
  render(<CardDrawer {...props} />)
  return props
}

describe('CardDrawer', () => {
  it('lists parents, comments and runs with an Open chat link', () => {
    open()
    expect(screen.getByText('Schema')).toBeInTheDocument()
    expect(screen.getByText('use REST')).toBeInTheDocument()
    expect(screen.getByText('drafted the routes')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open chat' })).toHaveAttribute('href', '/c/sess_9')
  })

  it('a review card offers Done, which hands the move to the page', async () => {
    const props = open()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(props.onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'API' }), { status: 'done', needs: 'summary' })
  })

  it('Delete is offered only on triage or archived cards', () => {
    open({ status: 'review' })
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    cleanup()
    open({ status: 'triage' })
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('sends a comment', async () => {
    const props = open()
    await userEvent.type(screen.getByRole('textbox', { name: 'Comment' }), 'looks good')
    await userEvent.click(screen.getByRole('button', { name: 'Comment' }))
    expect(props.onComment).toHaveBeenCalledWith(expect.objectContaining({ id: 'API' }), 'looks good')
  })
})

describe('CardDrawer edits survive a refresh', () => {
  it('keeps unsaved edits when the same card comes back with a newer revision', async () => {
    const target = card('API', { title: 'API' })
    const props = { cards: [target], agents, onClose: vi.fn(), onSave: vi.fn(), onMove: vi.fn(), onComment: vi.fn(async () => undefined), onDelete: vi.fn() }
    const { rerender } = render(<CardDrawer card={target} {...props} />)
    const title = screen.getByRole('textbox', { name: 'Title' })
    await userEvent.clear(title)
    await userEvent.type(title, 'API v2')
    rerender(<CardDrawer card={{ ...target, revision: 2, comments: [{ id: 'k', author: 'agent', text: 'hi', created_at: 1 }] }} {...props} />)
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('API v2')
    expect(screen.getByText('hi')).toBeInTheDocument()
  })

  it('shows the server value again once nothing is edited', () => {
    const target = card('API', { title: 'API' })
    const props = { cards: [target], agents, onClose: vi.fn(), onSave: vi.fn(), onMove: vi.fn(), onComment: vi.fn(async () => undefined), onDelete: vi.fn() }
    const { rerender } = render(<CardDrawer card={target} {...props} />)
    rerender(<CardDrawer card={{ ...target, revision: 2, title: 'Renamed elsewhere' }} {...props} />)
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Renamed elsewhere')
  })
})

describe('MoveDialog', () => {
  it('keeps what was typed when the move is refused', async () => {
    const { MoveDialog } = await import('@/ui/kanban/CardDialogs')
    const onSubmit = vi.fn(async () => false)
    render(<MoveDialog card={card('API', { status: 'ready' })} move={{ status: 'blocked', needs: 'reason' }} onClose={vi.fn()} onSubmit={onSubmit} />)
    await userEvent.type(screen.getByRole('textbox', { name: 'Reason' }), 'need a key')
    await userEvent.click(screen.getByRole('button', { name: 'Block' }))
    expect(onSubmit).toHaveBeenCalledWith({ reason: 'need a key' })
    expect(screen.getByRole('textbox', { name: 'Reason' })).toHaveValue('need a key')
  })
})
