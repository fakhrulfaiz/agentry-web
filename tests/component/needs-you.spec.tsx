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
const { BotsPage } = await import('@/ui/bots/BotsPage')

const room: Room = {
  id: 'room_team', object: 'room', owner_id: 'owner', kind: 'group', name: 'Team',
  responder_mode: 'mentions', lead_bot_id: 'bot_ada', member_bot_ids: ['bot_ada', 'bot_bob'],
  active_bot_id: 'bot_ada', busy: true, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}
const bots: Bot[] = [{
  id: 'bot_ada', bot_id: 'bot_ada', object: 'bot', owner_id: 'owner', source_agent_id: null,
  name: 'Ada', description: null, handle: 'ada', greeting: null, social_prompt: null,
  presence: 'working', contact_scope: null, created_at: 1, updated_at: 2,
}]
const approval: RoomMessage = {
  id: 'm1', object: 'room.message', room_id: room.id, author: { kind: 'bot', bot_id: 'bot_ada' },
  role: 'approval', text: 'Allow git push? (a1)', session_id: 'sess_1', created_at: '2026-11-30T00:00:01Z',
}
const queued: RoomMessage = {
  id: 'm2', object: 'room.message', room_id: room.id, author: { kind: 'you' }, role: 'user',
  text: 'and then deploy', session_id: null, created_at: '2026-11-30T00:00:02Z',
}

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listRooms.mockResolvedValue({ object: 'list', data: [room] })
  apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [approval, queued] })
  apiMock.listBots.mockResolvedValue({ object: 'list', data: bots })
  apiMock.getSession.mockResolvedValue({
    id: 'sess_1', status: 'requires_action', required_actions: [{ type: 'approval', id: 'a1', kind: 'tool_approval', prompt: 'Allow git push?', options: ['approve', 'deny'] }],
  })
  apiMock.answerAction.mockResolvedValue(undefined)
})
afterEach(() => cleanup())

describe('Needs-you panel', () => {
  it('links an unanswered approval to its room and answers it on the owning bot session', async () => {
    const user = userEvent.setup()
    render(<NeedsYouPanel />)
    const row = await screen.findByText(/Allow git push\?/)
    expect(await screen.findByRole('link', { name: /Team/ })).toHaveAttribute('href', '/bots/rooms/room_team')
    await user.click(within(row.closest('li') ?? row.parentElement!).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(apiMock.answerAction).toHaveBeenCalledWith('sess_1', 'a1', { decision: 'approve' }))
  })

  it('shows nothing when the session has already answered the approval', async () => {
    apiMock.getSession.mockResolvedValue({ id: 'sess_1', status: 'idle', required_actions: [] })
    render(<NeedsYouPanel />)
    await waitFor(() => expect(apiMock.getSession).toHaveBeenCalledWith('sess_1'))
    expect(screen.queryByText('Allow git push?')).not.toBeInTheDocument()
  })

  it('labels room rows with their status', async () => {
    render(<BotsPage />)
    expect(await screen.findByText(/needs you · queued/)).toBeInTheDocument()
  })
})
