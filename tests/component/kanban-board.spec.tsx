// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KanbanCard } from '@/api/types'

const list = vi.fn()
vi.mock('@/api/client', () => ({
  api: { listKanbanCards: (archived: boolean) => list(archived), listAgents: async () => ({ data: [] }) },
  ApiError: class extends Error {},
  isSignedOut: () => false,
}))

const { KanbanBoard } = await import('@/ui/kanban/KanbanBoard')
const { MoveDialog } = await import('@/ui/kanban/CardDialogs')
const { useKanban } = await import('@/kanban/use-kanban')
const { KanbanPage } = await import('@/ui/kanban/KanbanPage')
const { PageScopeProvider } = await import('@/ui/shared/page-scope')

afterEach(cleanup)

function card(id: string, over: Partial<KanbanCard> = {}): KanbanCard {
  return {
    id, title: id, body: '', priority: 0, status: 'todo', assignee: null, parents: [], comments: [], runs: [],
    blocked_reason: null, scheduled_at: null, failures: 0, revision: 1, created_at: 1, updated_at: 1, ...over,
  }
}

describe('Kanban board', () => {
  it('counts parents the filter hides, and a hidden archived parent as done', () => {
    const child = card('API', { parents: ['Schema', 'Design', 'Old'] })
    const all = [child, card('Schema', { status: 'done' }), card('Design')]
    render(<KanbanBoard cards={[child]} allCards={all} agents={[]} onOpen={vi.fn()} onMove={vi.fn()} />)
    expect(screen.getByText('2/3 parents')).toBeInTheDocument()
  })

  it('starts the move dialog empty for another card', async () => {
    const props = { move: { status: 'blocked', needs: 'reason' } as const, onClose: vi.fn(), onSubmit: vi.fn(async () => false) }
    const view = render(<MoveDialog card={card('a')} {...props} />)
    await userEvent.type(screen.getByRole('textbox', { name: 'Reason' }), 'needs a key')
    view.rerender(<MoveDialog card={card('b')} {...props} />)
    expect(screen.getByRole('textbox', { name: 'Reason' })).toHaveValue('')
  })

  it('schedules with a date and time field', async () => {
    const onSubmit = vi.fn(async () => true)
    render(<MoveDialog card={card('a')} move={{ status: 'scheduled', needs: 'time' }} onClose={vi.fn()} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(onSubmit).not.toHaveBeenCalled()
    await userEvent.type(screen.getByRole('combobox', { name: 'Run at' }), '12/20/2026{Enter}')
    await userEvent.clear(screen.getByRole('textbox', { name: 'Run at time' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Run at time' }), '9:00 AM{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(onSubmit).toHaveBeenCalledWith({ at: Math.floor(new Date(2026, 11, 20, 9, 0).getTime() / 1000) })
  })

  it('a slow older refresh never replaces a newer one', async () => {
    let finishOld!: (v: { data: KanbanCard[] }) => void
    list.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve }))
    list.mockResolvedValue({ data: [card('new')] })
    const { result } = renderHook(() => useKanban())
    await act(() => result.current.reload())
    await act(async () => { finishOld({ data: [card('old')] }) })
    expect(result.current.cards?.map(c => c.id)).toEqual(['new'])
  })

  it('offers a card its moves and runs the one clicked', async () => {
    const onMove = vi.fn()
    render(<KanbanBoard cards={[card('Ship', { status: 'blocked' })]} agents={[]} onOpen={vi.fn()} onMove={onMove} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ready: Ship' }))
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: 'Ship' }), { status: 'ready' })
  })

  it('inside a scope shows only the sources\' cards', async () => {
    list.mockResolvedValue({ data: [card('bot work', { assignee: 'bot_ada' }), card('agent work', { assignee: 'agent_a' }), card('nobody')] })
    const scope = { sources: [{ id: 'bot_ada', label: 'Ada' }], sourceOf: () => undefined, sessions: () => [], chatHref: () => '/bots', featuredEnvironmentIds: new Set<string>() }
    render(<PageScopeProvider scope={scope}><KanbanPage /></PageScopeProvider>)
    expect(await screen.findByText('bot work')).toBeInTheDocument()
    expect(screen.queryByText('agent work')).not.toBeInTheDocument()
    expect(screen.queryByText('nobody')).not.toBeInTheDocument()
  })

  it('on the chat board leaves out the hidden assignees\' cards', async () => {
    list.mockResolvedValue({ data: [card('bot work', { assignee: 'bot_ada' }), card('nobody')] })
    render(<KanbanPage hiddenAssignees={new Set(['bot_ada'])} />)
    expect(await screen.findByText('nobody')).toBeInTheDocument()
    expect(screen.queryByText('bot work')).not.toBeInTheDocument()
  })
})
