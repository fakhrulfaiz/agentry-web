// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot, Room, RoomMessage } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  getRoom: vi.fn(),
  listRoomMessages: vi.fn(),
  listBots: vi.fn(),
  listSessions: vi.fn(),
  sendRoomMessage: vi.fn(),
  handoffRoom: vi.fn(),
  stopRoom: vi.fn(),
}))
const live = vi.hoisted(() => ({ sessions: [] as string[], items: [] as unknown[] }))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})
vi.mock('@/chat/use-conversation', () => ({
  goToLogin: vi.fn(),
  useConversation: (sessionId: string) => {
    live.sessions.push(sessionId)
    return {
    state: { sessionId, status: 'idle', items: live.items },
    loaded: true, ready: true, firstSend: null, connection: 'live', closedReason: null,
    send: vi.fn(async () => {}), stop: vi.fn(async () => {}), answer: vi.fn(async () => {}), runCommand: vi.fn(async () => {}),
    }
  },
}))

const { BotRoom } = await import('@/ui/bots/BotRoom')

const room: Room = {
  id: 'room_team', object: 'room', owner_id: 'owner', kind: 'group', name: 'Team',
  responder_mode: 'mentions', lead_bot_id: 'bot_ada', member_bot_ids: ['bot_ada', 'bot_bob', 'bot_cara'],
  active_bot_id: 'bot_ada', busy: false, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}

function bot(id: string, name: string, handle: string, scope: string[] | null = null): Bot {
  return {
    id, bot_id: id, object: 'bot', owner_id: 'owner', source_agent_id: null, name, description: null,
    handle, greeting: null, social_prompt: null, presence: 'available', contact_scope: scope, created_at: 1, updated_at: 2,
  }
}

const BOTS = [
  { ...bot('bot_ada', 'Ada', 'ada', ['bot_bob']), icon: 'mail', color: 'teal' },
  bot('bot_bob', 'Bob', 'bob'),
  bot('bot_cara', 'Cara', 'cara'),
  bot('bot_dan', 'Dan', 'dan'),
]

function message(id: string, partial: Partial<RoomMessage>): RoomMessage {
  return {
    id, object: 'room.message', room_id: room.id, author: { kind: 'you' }, role: 'user', text: 'hello',
    session_id: null, created_at: '2026-11-30T00:00:01Z', ...partial,
  }
}

const MESSAGES = [
  message('m1', { text: 'Team, what did we ship?' }),
  message('m2', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'I shipped the renderer.' }),
  message('m3', { author: { kind: 'bot', bot_id: 'bot_bob' }, role: 'assistant', text: 'I wrote the release notes.' }),
]

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  live.sessions.length = 0
  apiMock.getRoom.mockResolvedValue(room)
  apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: MESSAGES })
  apiMock.listBots.mockResolvedValue({ object: 'list', data: BOTS })
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [{ id: 'sess_room_ada' }] })
  apiMock.sendRoomMessage.mockImplementation(async (_id: string, text: string) => ({ responders: ['bot_ada'], queued: false, ambiguous: false, message: message('m4', { text }) }))
  apiMock.handoffRoom.mockResolvedValue({ ...room, active_bot_id: 'bot_bob' })
  apiMock.stopRoom.mockResolvedValue({ id: room.id, object: 'room.stopped', stopped: true, queued: 1, room })
})
afterEach(() => cleanup())

describe('BotRoom', () => {
  it('shows bot-authored lines with distinct avatars and names', async () => {
    render(<BotRoom roomId="room_team" />)
    expect(await screen.findByText('I shipped the renderer.')).toBeInTheDocument()
    expect(screen.getByText('I wrote the release notes.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Ada' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Bob' })).toBeInTheDocument()
  })

  it('sends a line through the room, not a private chat session', async () => {
    const user = userEvent.setup()
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('I shipped the renderer.')
    await user.click(screen.getByRole('textbox', { name: 'Message input' }))
    await user.keyboard('ping{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith('room_team', 'ping'))
  })

  it('follows the room bot’s saved session so a live turn can stream', async () => {
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('I shipped the renderer.')
    await waitFor(() => expect(apiMock.listSessions).toHaveBeenCalledWith({ metadata: { room_id: 'room_team', bot_id: 'bot_ada' }, limit: 1 }))
    await waitFor(() => expect(live.sessions).toContain('sess_room_ada'))
  })

  it('explains how to address a bot and warns when a name is ambiguous', async () => {
    const user = userEvent.setup()
    apiMock.sendRoomMessage.mockResolvedValueOnce({ responders: [], queued: false, ambiguous: true, message: message('m4', { text: '@A' }) })
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('I shipped the renderer.')
    expect(screen.getByText(/@ada/)).toBeInTheDocument()
    expect(screen.getByText(/@everyone/)).toBeInTheDocument()
    await user.click(screen.getByRole('textbox', { name: 'Message input' }))
    await user.keyboard('@A{Enter}')
    expect(await screen.findByText(/more than one bot/i)).toBeInTheDocument()
  })

  it('offers a handoff only to room members inside the acting bot’s contact scope', async () => {
    const user = userEvent.setup()
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('I shipped the renderer.')
    await user.click(screen.getByRole('button', { name: 'Hand off to…' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Bob' })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Cara' })).not.toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Dan' })).not.toBeInTheDocument()
  })
})
