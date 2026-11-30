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
const nav = vi.hoisted(() => ({ query: '', push: vi.fn() }))
const roster = vi.hoisted(() => ({ announce: vi.fn() }))
vi.mock('@/ui/bots/bot-roster-events', () => ({
  BOT_ROSTER_CHANGED: 'agentry:bot-roster-changed',
  announceBotRosterChanged: roster.announce,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.query),
}))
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
  id: 'room_team', object: 'room', kind: 'group', name: 'Team',
  responder_mode: 'mentions', lead_bot_id: 'bot_ada', member_bot_ids: ['bot_ada', 'bot_bob', 'bot_cara'],
  active_bot_id: 'bot_ada', busy: false, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}

function bot(id: string, name: string, handle: string, scope: string[] | null = null): Bot {
  return {
    id, bot_id: id, object: 'bot', source_agent_id: null, name, description: null,
    handle, greeting: null, social_prompt: null, presence: 'available', contact_scope: scope, created_at: 1, updated_at: 2,
  }
}

const dmRoom: Room = {
  ...room, id: 'room_dm_ada', kind: 'dm', name: null,
  lead_bot_id: null, active_bot_id: 'bot_ada', member_bot_ids: ['bot_ada'],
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

function datedLine(id: string, text: string, createdAt: string): RoomMessage {
  return message(id, { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text, created_at: createdAt })
}

const MESSAGES = [
  message('m1', { text: 'Team, what did we ship?' }),
  message('m2', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'I shipped the renderer.' }),
  message('m3', { author: { kind: 'bot', bot_id: 'bot_bob' }, role: 'assistant', text: 'I wrote the release notes.' }),
  message('m5', { author: { kind: 'bot', bot_id: 'bot_bob' }, role: 'approval', text: 'Allow deploy? (a2)', session_id: 'sess_room_bob' }),
]

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  live.sessions.length = 0
  live.items.length = 0
  nav.query = ''
  nav.push.mockReset()
  roster.announce.mockReset()
  apiMock.getRoom.mockResolvedValue(room)
  apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: MESSAGES })
  apiMock.listBots.mockResolvedValue({ object: 'list', data: BOTS })
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [{ id: 'sess_room_ada', agent: { model: 'test-model' } }] })
  apiMock.sendRoomMessage.mockImplementation(async (_id: string, text: string) => ({ responders: ['bot_ada'], queued: false, ambiguous: false, message: message('m4', { text }) }))
  apiMock.handoffRoom.mockResolvedValue({ ...room, active_bot_id: 'bot_bob' })
  apiMock.stopRoom.mockResolvedValue({ id: room.id, object: 'room.stopped', stopped: true, queued: 1, room })
})
afterEach(() => cleanup())

describe('BotRoom', () => {
  it('shows bot-authored lines with distinct avatars and names in a chat log', async () => {
    render(<BotRoom roomId="room_team" />)
    expect(await screen.findByText('I shipped the renderer.')).toBeInTheDocument()
    expect(screen.getByText('I wrote the release notes.')).toBeInTheDocument()
    expect(screen.getByRole('log')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Ada' })).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: 'Bob' }).length).toBeGreaterThan(0)
  })

  it('groups consecutive lines from the same bot while naming each one', async () => {
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [
      ...MESSAGES.slice(0, 3),
      message('m4', { author: { kind: 'bot', bot_id: 'bot_bob' }, role: 'assistant', text: 'And I filed the ticket.' }),
      ...MESSAGES.slice(3),
    ] })
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    expect(within(log).getAllByText('Bob')).toHaveLength(2)
    expect(within(log).getByText('I wrote the release notes.')).toBeInTheDocument()
    expect(within(log).getByText('And I filed the ticket.')).toBeInTheDocument()
  })

  it('shows a streamed reply once after its stored form arrives', async () => {
    const streamed = { kind: 'assistant' as const, id: 'item_1', text: 'Streaming reply', streaming: true }
    live.items.push(streamed)
    const stored = message('m-stored', {
      author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'Stored reply',
      session_id: 'sess_room_ada', item_id: 'item_1',
    })
    apiMock.listRoomMessages
      .mockResolvedValueOnce({ object: 'list', data: MESSAGES })
      .mockResolvedValue({ object: 'list', data: [...MESSAGES, stored] })
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('Streaming reply')
    // A fresh live item list re-runs the stream effect after the stored line arrives.
    live.items = [streamed, { kind: 'action', id: 'a-live', action: { type: 'approval', kind: 'tool_approval', id: 'a-live', prompt: 'Proof live turn', tool_name: 'deploy', options: ['approve', 'deny'] } }]
    await userEvent.click(screen.getByRole('textbox', { name: 'Message input' }))
    await userEvent.keyboard('refresh{Enter}')
    expect(await screen.findByText('Proof live turn')).toBeInTheDocument()
    expect(screen.getAllByText('Stored reply')).toHaveLength(1)
    expect(screen.queryByText('Streaming reply')).not.toBeInTheDocument()
  })

  it('shows a queued line as a system notice, not a user bubble', async () => {
    const user = userEvent.setup()
    // Hold the refresh after sending: the queued flag is transient until the API stores the line.
    let finishRefresh: (() => void) | undefined
    apiMock.getRoom.mockResolvedValueOnce(room).mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = () => resolve(room) }))
    apiMock.sendRoomMessage.mockResolvedValueOnce({ responders: ['bot_ada'], queued: true, ambiguous: false, message: message('mq', { text: 'also check the deploy' }) })
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    await user.click(screen.getByRole('textbox', { name: 'Message input' }))
    await user.keyboard('also check the deploy{Enter}')
    await waitFor(() => expect(within(log).getByText(/queued/i)).toBeInTheDocument())
    expect(within(log).queryByText('also check the deploy')).not.toBeInTheDocument()
    finishRefresh?.()
  })

  it('shows the owner line without an avatar or name', async () => {
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    expect(within(log).getByText('Team, what did we ship?')).toBeInTheDocument()
    expect(within(log).queryByRole('img', { name: 'You' })).not.toBeInTheDocument()
    expect(within(log).queryByText('You')).not.toBeInTheDocument()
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
    await waitFor(() => expect(apiMock.listSessions).toHaveBeenCalledWith({ metadata: { room_id: 'room_team', bot_id: 'bot_ada' }, limit: 20 }))
    await waitFor(() => expect(live.sessions).toContain('sess_room_ada'))
  })

  it('opens the approval session named by a needs-you deep link', async () => {
    nav.query = 'session=sess_room_bob'
    live.items.push({
      kind: 'action', id: 'a2',
      action: { type: 'approval', kind: 'tool_approval', id: 'a2', prompt: 'Allow deploy?', tool_name: 'deploy', options: ['approve', 'deny'] },
    })
    render(<BotRoom roomId="room_team" />)

    await waitFor(() => expect(live.sessions).toContain('sess_room_bob'))
    expect(await screen.findByText('Allow deploy?')).toBeInTheDocument()
    expect(apiMock.listSessions).not.toHaveBeenCalled()
  })

  it('explains how to address a bot in the composer and warns when a name is ambiguous', async () => {
    const user = userEvent.setup()
    apiMock.sendRoomMessage.mockResolvedValueOnce({ responders: [], queued: false, ambiguous: true, message: message('m4', { text: '@A' }) })
    render(<BotRoom roomId="room_team" />)
    const input = await screen.findByRole('textbox', { name: 'Message input' })
    expect(screen.getAllByText(/@ada/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/@everyone/).length).toBeGreaterThan(0)
    await user.click(input)
    await user.keyboard('@A{Enter}')
    expect(await screen.findByText(/more than one bot/i)).toBeInTheDocument()
  })

  it('names a private room after its bot and offers an edit action', async () => {
    apiMock.getRoom.mockResolvedValue(dmRoom)
    render(<BotRoom roomId="room_dm_ada" />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Ada' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Ada' })).toBeInTheDocument()
  })

  it('names a group room without a bot edit action', async () => {
    render(<BotRoom roomId="room_team" />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Team' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument()
  })

  it('shows the model of the saved session and no doorway into Chat mode', async () => {
    render(<BotRoom roomId="room_team" />)
    expect(await screen.findByText('test-model')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open session' })).not.toBeInTheDocument()
  })

  it('offers a handoff only to room members inside the acting bot’s contact scope', async () => {
    const user = userEvent.setup()
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('I shipped the renderer.')
    await user.click(screen.getByRole('button', { name: 'Room options' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Hand off to Bob' })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Hand off to Cara' })).not.toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: 'Hand off to Dan' })).not.toBeInTheDocument()
  })

  it('keeps bot and owner bubbles quiet in a private room', async () => {
    apiMock.getRoom.mockResolvedValue(dmRoom)
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [
      message('m-owner', { text: 'Hi Ada' }),
      datedLine('m-bot', 'Hello from Ada', '2026-11-30T08:00:00'),
    ] })
    render(<BotRoom roomId="room_dm_ada" />)
    const log = await screen.findByRole('log')
    expect(within(log).getByText('Hello from Ada')).toBeInTheDocument()
    expect(within(log).queryByRole('img', { name: 'Ada' })).not.toBeInTheDocument()
    expect(within(log).queryByText('You')).not.toBeInTheDocument()
  })

  it('names the private room’s bot in the composer placeholder', async () => {
    apiMock.getRoom.mockResolvedValue(dmRoom)
    render(<BotRoom roomId="room_dm_ada" />)
    expect(await screen.findByText('Message Ada')).toBeInTheDocument()
  })

  it('shows a bot’s greeting as the only bubble in an empty private room', async () => {
    apiMock.getRoom.mockResolvedValue(dmRoom)
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [] })
    apiMock.listBots.mockResolvedValue({ object: 'list', data: [
      { ...BOTS[0]!, greeting: 'Hi, I’m Ada. Ask me anything.' },
    ] })
    render(<BotRoom roomId="room_dm_ada" />)
    const log = await screen.findByRole('log')
    expect(await within(log).findByText('Hi, I’m Ada. Ask me anything.')).toBeInTheDocument()
    expect(within(log).queryByRole('img', { name: 'Ada' })).not.toBeInTheDocument()
  })

  it('separates stored lines after a gap of more than an hour', async () => {
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [
      datedLine('m6', 'Morning', '2026-11-30T06:00:00'),
      datedLine('m8', 'Later', '2026-11-30T08:00:00'),
    ] })
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    await waitFor(() => expect(within(log).getAllByRole('separator')).toHaveLength(2))
    expect(within(log).getByRole('separator', { name: /6:00/ })).toBeInTheDocument()
    expect(within(log).getByRole('separator', { name: /8:00/ })).toBeInTheDocument()
  })

  it('uses one separator for stored lines a minute apart', async () => {
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [
      datedLine('m1', 'First', '2026-11-30T08:00:00'),
      datedLine('m2', 'Next', '2026-11-30T08:01:00'),
    ] })
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    await waitFor(() => expect(within(log).getAllByRole('separator')).toHaveLength(1))
    expect(within(log).getByText('First')).toBeInTheDocument()
    expect(within(log).getByText('Next')).toBeInTheDocument()
  })

  it('gives an undated live line no separator of its own', async () => {
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [
      datedLine('m1', 'Stored line', '2026-11-30T08:00:00'),
    ] })
    live.items.push({ kind: 'assistant', id: 'item-live', text: 'Live line', streaming: true })
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    expect(await within(log).findByText('Live line')).toBeInTheDocument()
    expect(within(log).getAllByRole('separator')).toHaveLength(1)
    expect(within(log).queryByText(/Invalid/i)).not.toBeInTheDocument()
  })

  it('refreshes the bot roster after a room line is accepted', async () => {
    const user = userEvent.setup()
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('I shipped the renderer.')
    expect(roster.announce).not.toHaveBeenCalled()
    await user.click(screen.getByRole('textbox', { name: 'Message input' }))
    await user.keyboard('ping{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith('room_team', 'ping'))
    expect(roster.announce).toHaveBeenCalledTimes(1)
  })
})

describe('BotRoom panels', () => {
  it('keeps the workspace closed until asked, and unavailable before the first session', async () => {
    const user = userEvent.setup()
    render(<BotRoom roomId="room_team" />)
    const open = await screen.findByRole('button', { name: 'Open workspace panel' })
    await waitFor(() => expect(open).not.toHaveAttribute('aria-disabled', 'true'))
    expect(screen.queryByTestId('preview-panel')).not.toBeInTheDocument()
    await user.click(open)
    expect(await screen.findByTestId('preview-panel')).toBeInTheDocument()
    cleanup()
    apiMock.listSessions.mockResolvedValue({ object: 'list', data: [] })
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('I shipped the renderer.')
    await user.click(screen.getByRole('button', { name: 'Open workspace panel' }))
    expect(screen.queryByTestId('preview-panel')).not.toBeInTheDocument()
  })
})
