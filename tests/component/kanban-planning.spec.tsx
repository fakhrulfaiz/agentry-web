// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KanbanCard } from '@/api/types'

const card = (id: string, over: Partial<KanbanCard> = {}): KanbanCard => ({ id, title: id, body: '', priority: 0, labels: [], due_on: null, status: 'todo', assignee: null, parents: [], comments: [], runs: [], blocked_reason: null, scheduled_at: null, failures: 0, revision: 1, created_at: 1, updated_at: 1, ...over })
const cards = [card('Fix login', { labels: ['Bug'], due_on: '2020-01-01' }), card('Write guide', { labels: ['Docs'] })]
vi.mock('@/api/client', () => ({ api: { listKanbanCards: async () => ({ data: cards }), listAgents: async () => ({ data: [] }), listSandboxEnvironments: async () => ({ data: [] }) }, ApiError: class extends Error {}, isSignedOut: () => false }))

const { KanbanPage } = await import('@/ui/kanban/KanbanPage')
const { CardDrawer } = await import('@/ui/kanban/CardDrawer')
afterEach(cleanup)

describe('labels, due days and search', () => {
  it('shows them on the card, and search hides the rest', async () => {
    render(<KanbanPage />)
    await waitFor(() => expect(screen.getAllByText('Fix login').length).toBeGreaterThan(0))
    expect(screen.getAllByText('Bug').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/^Late, due /).length).toBeGreaterThan(0)
    const search = screen.getByRole('searchbox', { name: 'Search cards' })
    await userEvent.type(search, 'docs guide')
    expect(screen.queryByText('Fix login')).not.toBeInTheDocument()
    expect(screen.getAllByText('Write guide').length).toBeGreaterThan(0)
    await userEvent.type(search, ' nothing')
    expect(screen.getByText('No cards match')).toBeInTheDocument()
  })

  it('saves a new label from the drawer and keeps the day; an older API gets neither', async () => {
    const onSave = vi.fn(async () => undefined)
    const rest = { cards, agents: [], onClose: vi.fn(), onSave, onMove: vi.fn(), onComment: vi.fn(), onDelete: vi.fn() }
    const { rerender } = render(<CardDrawer card={cards[0]!} {...rest} />)
    await userEvent.type(screen.getByRole('combobox', { name: /Labels/ }), 'Urgent')
    await userEvent.click(await screen.findByRole('option', { name: /Urgent/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenLastCalledWith(cards[0], expect.objectContaining({ labels: ['Bug', 'Urgent'], due_on: '2020-01-01' }))
    const { labels: _l, due_on: _d, ...old } = card('Old')
    rerender(<CardDrawer card={old} {...rest} />)
    expect(screen.queryByRole('combobox', { name: /Labels/ })).not.toBeInTheDocument()
  })
})
