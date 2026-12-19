// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot, Room, RoomMessage } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  listRooms: vi.fn(),
  listRoomMessages: vi.fn(),
  listBots: vi.fn(),
  getSession: vi.fn(),
  answerAction: vi.fn(),
  listKanbanCards: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const { NeedsYouPanel } = await import('@/ui/bots/NeedsYouPanel')
const { BOT_ROSTER_CHANGED } = await import('@/ui/bots/bot-roster-events')

const room: Room = {
  id: 'room_team', object: 'room', kind: 'dm', name: 'Team',
  member_bot_ids: ['bot_ada', 'bot_bob'],
  busy: true, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}
const bots: Bot[] = [{
  id: 'bot_ada', bot_id: 'bot_ada', object: 'bot', source_agent_id: null,
  name: 'Ada', description: null, handle: 'ada', greeting: null, social_prompt: null,
  presence: 'working', contact_scope: null, created_at: 1, updated_at: 2,
}, {
  id: 'bot_bob', bot_id: 'bot_bob', object: 'bot', source_agent_id: null,
  name: 'Bob', description: null, handle: 'bob', greeting: null, social_prompt: null,
  presence: 'working', contact_scope: null, created_at: 1, updated_at: 2,
}]
const approval: RoomMessage = {
  id: 'm1', object: 'room.message', room_id: room.id, author: { kind: 'bot', bot_id: 'bot_ada' },
  role: 'approval', text: 'Allow git push? (a1)', session_id: 'sess_1', created_at: '2026-11-30T00:00:01Z',
}
const otherApproval: RoomMessage = {
  id: 'm3', object: 'room.message', room_id: room.id, author: { kind: 'bot', bot_id: 'bot_bob' },
  role: 'approval', text: 'Allow deploy? (a2)', session_id: 'sess_bob', created_at: '2026-11-30T00:00:03Z',
}
const queued: RoomMessage = {
  id: 'm2', object: 'room.message', room_id: room.id, author: { kind: 'you' }, role: 'user',
  text: 'and then deploy', session_id: null, created_at: '2026-11-30T00:00:02Z',
}

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listRooms.mockResolvedValue({ object: 'list', data: [room] })
  apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [approval, queued, otherApproval] })
  apiMock.listBots.mockResolvedValue({ object: 'list', data: bots })
  apiMock.getSession.mockImplementation(async (id: string) => ({
    id, status: 'requires_action', required_actions: [{
      type: 'approval', id: id === 'sess_bob' ? 'a2' : 'a1', kind: 'tool_approval',
      prompt: id === 'sess_bob' ? 'Allow deploy?' : 'Allow git push?', options: ['approve', 'deny'],
    }],
  }))
  apiMock.answerAction.mockResolvedValue(undefined)
  apiMock.listKanbanCards.mockResolvedValue({ object: 'list', data: [] })
})
afterEach(() => cleanup())

describe('Needs-you panel', () => {
  it('lists a question a Kanban card is waiting on, with a way to the card’s chat', async () => {
    apiMock.listRooms.mockResolvedValue({ object: 'list', data: [] })
    apiMock.listKanbanCards.mockResolvedValue({ object: 'list', data: [{
      id: 'kb_1', title: 'Research topics', status: 'running', assignee: 'bot_ada', needs_you: true,
      runs: [{ id: 'kr_1', session_id: 'sess_card', outcome: 'running' }],
    }] })
    apiMock.getSession.mockResolvedValue({ id: 'sess_card', status: 'requires_action', required_actions: [{ type: 'approval', id: 'q1', kind: 'user_question', prompt: 'Which three topics?', options: [] }] })
    render(<NeedsYouPanel />)
    await screen.findByText(/Ada: Which three topics\?/)
    expect(screen.getByRole('link', { name: 'Research topics' })).toHaveAttribute('href', '/bots/chat/sess_card')
    expect(screen.getByRole('link', { name: 'Answer' })).toHaveAttribute('href', '/bots/chat/sess_card')
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
  })

  it('links an unanswered approval to its room and answers it on the owning bot session', async () => {
    const user = userEvent.setup()
    render(<NeedsYouPanel />)
    const row = await screen.findByText(/Allow git push\?/)
    expect((await screen.findAllByRole('link', { name: /Team/ })).map((link) => link.getAttribute('href'))).toContain('/bots/bot_ada?chat=room_team&session=sess_1')
    await user.click(within(row.closest('li') ?? row.parentElement!).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(apiMock.answerAction).toHaveBeenCalledWith('sess_1', 'a1', { decision: 'approve' }))
  })

  it('tells the shared roster to reload when a card is answered', async () => {
    const user = userEvent.setup()
    const changed = vi.fn()
    window.addEventListener(BOT_ROSTER_CHANGED, changed)
    render(<NeedsYouPanel />)
    const row = await screen.findByText(/Allow git push\?/)
    await user.click(within(row.closest('li') ?? row.parentElement!).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(changed).toHaveBeenCalled())
    window.removeEventListener(BOT_ROSTER_CHANGED, changed)
  })

  it('keeps each approval’s owning session in its room link', async () => {
    render(<NeedsYouPanel />)
    expect(await screen.findByText(/Allow deploy\?/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Team/ }).map((link) => link.getAttribute('href')).sort()).toEqual([
      '/bots/bot_ada?chat=room_team&session=sess_1',
      '/bots/bot_ada?chat=room_team&session=sess_bob',
    ])
  })

  it('shows nothing when the session has already answered the approval', async () => {
    apiMock.getSession.mockResolvedValue({ id: 'sess_1', status: 'idle', required_actions: [] })
    render(<NeedsYouPanel />)
    await waitFor(() => expect(apiMock.getSession).toHaveBeenCalledWith('sess_1'))
    expect(screen.queryByText('Allow git push?')).not.toBeInTheDocument()
  })

})
