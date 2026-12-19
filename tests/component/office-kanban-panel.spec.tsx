// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KanbanCard } from '@/api/types'
import { KanbanPanel } from '@/ui/bots/office/KanbanPanel'

afterEach(() => cleanup())

const card = (id: string, title: string, status: string, extra: Partial<KanbanCard> = {}): KanbanCard => ({
  id, title, body: '', priority: 0, status: status as KanbanCard['status'], assignee: 'b1', parents: [], comments: [], runs: [],
  blocked_reason: null, scheduled_at: null, failures: 0, revision: 1, created_at: 1, updated_at: 1, ...extra,
})
const props = { botName: () => 'Nova', error: null, onOpen: vi.fn(), onNew: vi.fn(), onClose: vi.fn() }

describe('office Kanban panel', () => {
  it('lists a blocked card with its reason and opens it', async () => {
    const onOpen = vi.fn()
    const user = userEvent.setup()
    render(<KanbanPanel {...props} onOpen={onOpen} cards={[card('c1', 'Rotate keys', 'blocked', { blocked_reason: 'Waiting for ops' }), card('c2', 'Write docs', 'todo')]} />)
    expect(screen.getByText(/Blocked/)).toBeInTheDocument()
    expect(screen.getByText('Nova · Waiting for ops')).toBeInTheDocument()
    await user.click(screen.getByText('Rotate keys'))
    expect(onOpen).toHaveBeenCalledWith('c1')
  })

  it('shows the board error in a banner and still offers New card', async () => {
    const onNew = vi.fn()
    const user = userEvent.setup()
    render(<KanbanPanel {...props} onNew={onNew} cards={[]} error="Could not load the board." />)
    expect(screen.getByText('Could not load the board.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'New card' }))
    expect(onNew).toHaveBeenCalled()
  })

  it('links to the full board', () => {
    render(<KanbanPanel {...props} cards={[]} />)
    expect(screen.getByRole('link', { name: 'Open board' })).toHaveAttribute('href', '/bots/kanban')
  })
})
