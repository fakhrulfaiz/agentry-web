// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import type { Bot, Room, RoomMessage } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  getRoom: vi.fn(),
  listRoomMessages: vi.fn(),
  listBots: vi.fn(),
  listSessions: vi.fn(),
  sendRoomMessage: vi.fn(),
  roomRewindPreview: vi.fn(),
  handoffRoom: vi.fn(),
  stopRoom: vi.fn(),
  subagents: vi.fn(),
}))
const live = vi.hoisted(() => ({ more: {} as object, sessions: [] as string[], items: [] as unknown[] }))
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
    state: { sessionId, status: 'idle', items: live.items, ...live.more },
    loaded: true, ready: true, firstSend: null, connection: 'live', closedReason: null,
    send: vi.fn(async () => {}), stop: vi.fn(async () => {}), answer: vi.fn(async () => {}), runCommand: vi.fn(async () => {}),
    }
  },
}))

const { BotRoom } = await import('@/ui/bots/BotRoom')

const room: Room = {
  id: 'room_team', object: 'room', kind: 'dm', name: null,
  member_bot_ids: ['bot_ada'], busy: false, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}

function bot(id: string, name: string, handle: string, scope: string[] | null = null): Bot {
  return {
    id, bot_id: id, object: 'bot', source_agent_id: null, name, description: null,
    handle, greeting: null, social_prompt: null, presence: 'available', contact_scope: scope, created_at: 1, updated_at: 2,
  }
}

const dmRoom: Room = { ...room, id: 'room_dm_ada' }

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
  live.more = {}
  nav.query = ''
  nav.push.mockReset()
  roster.announce.mockReset()
  apiMock.getRoom.mockResolvedValue(room)
  apiMock.subagents.mockResolvedValue([])
  apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: MESSAGES })
  apiMock.listBots.mockResolvedValue({ object: 'list', data: BOTS })
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [{ id: 'sess_room_ada', agent: { model: 'test-model' } }] })
  apiMock.sendRoomMessage.mockImplementation(async (_id: string, text: string) => ({ responders: ['bot_ada'], queued: false, ambiguous: false, message: message('m4', { text }) }))
  apiMock.handoffRoom.mockResolvedValue({ ...room, active_bot_id: 'bot_bob' })
  apiMock.stopRoom.mockResolvedValue({ id: room.id, object: 'room.stopped', stopped: true, queued: 1, room })
})
afterEach(() => cleanup())

describe('BotRoom', () => {
  it('shows the helpers of a turn above what the bot wrote in it', async () => {
    const at = Date.parse('2026-11-30T10:00:00Z') / 1000
    const helper = (n: number) => ({ turns: [], items: [], subagent: { id: `sub_${n}`, object: 'agent.session.subagent', session_id: 's', parent_session_id: 's', status: 'closed', created_at: at + 1, closed_at: at + 9, name: `Helper ${n}` } })
    const calls = [1, 2].flatMap((n) => [
      { id: `c${n}`, type: 'function_call', name: 'subagent', call_id: `c${n}`, arguments: { description: `Part ${n}` }, status: 'completed', turn_id: 't1', step: 1, timing: { started_at_ms: at * 1000 + 1000, completed_at_ms: at * 1000 + 1100 } },
      { id: `o${n}`, type: 'function_call_output', call_id: `c${n}`, output: `started subagent sub_${n}`, status: 'completed', turn_id: 't1', timing: { completed_at_ms: at * 1000 + 1100 } },
    ])
    live.more = { turns: [{ id: 't1', object: 'agent.session.turn', session_id: 's', status: 'completed', created_at: at, started_at: at, completed_at: at + 10 }], log: calls, subagents: [helper(1), helper(2)] }
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [datedLine('old', 'Good morning', '2026-11-30T09:59:00Z'), datedLine('new', 'Both parts are done', '2026-11-30T10:00:10Z')] })
    render(<BotRoom roomId={room.id} />)
    const picture = await screen.findByTestId('team-picture')
    expect(picture).toHaveTextContent('2 subagents')
    expect(screen.getByText('Good morning').compareDocumentPosition(picture) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(picture.compareDocumentPosition(screen.getByText('Both parts are done')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows the files of a line, also of one without words, and sends an attached file with the next', async () => {
    const files = [{ id: 'file_1', name: 'invoice.pdf', media_type: 'application/pdf', bytes: 2048 }]
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [message('m1', { text: '', files })] })
    const upload = vi.spyOn(api, 'uploadFile').mockResolvedValue({ id: 'file_2', filename: 'notes.txt', bytes: 2, media_type: 'text/plain' } as never)
    const { container } = render(<BotRoom roomId="room_team" />)
    expect(await screen.findByText('invoice.pdf')).toBeInTheDocument()
    await userEvent.upload(container.querySelector<HTMLInputElement>('input[type=file]')!, new File(['hi'], 'notes.txt', { type: 'text/plain' }))
    await waitFor(() => expect(upload).toHaveBeenCalled())
    await screen.findByText('notes.txt')
    await userEvent.type(screen.getByRole('combobox', { name: 'Message input' }), 'read it{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith('room_team', 'read it', { files: [expect.objectContaining({ id: 'file_2' })], page: undefined }))
  })


  it('shows the files and the site a bot delivered', async () => {
    const from = { author: { kind: 'bot' as const, bot_id: 'bot_ada' }, session_id: 'sess_room_ada' }
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [
      message('m-files', { ...from, role: 'files', text: JSON.stringify({ files: [{ path: 'report.pdf' }] }) }),
      message('m-site', { ...from, role: 'site', text: JSON.stringify({ id: 'site_1', name: 'Menu', url: 'https://menu.example.app', destination: 'netlify', files: 2, size_bytes: 2048 }) }),
    ] })
    render(<BotRoom roomId="room_team" />)
    expect(await screen.findByRole('button', { name: 'File report.pdf' })).toBeInTheDocument()
    expect(screen.getByText('Menu')).toBeInTheDocument()
    expect(screen.queryByText(/size_bytes/)).not.toBeInTheDocument()
  })

  it('shows how a past question ended', async () => {
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [message('m-q', {
      author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'approval', text: 'Which folder?\nWhich file?', session_id: 'sess_room_ada',
      action: { id: 'appr_9', status: 'answered', answer: 'reports; a.csv' },
    })] })
    render(<BotRoom roomId="room_team" />)
    expect(await screen.findByText(/Which folder\?\s+Which file\? · reports; a\.csv/)).toBeInTheDocument()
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
    await userEvent.click(screen.getByRole('combobox', { name: 'Message input' }))
    await userEvent.keyboard('refresh{Enter}')
    expect(await screen.findByText('Proof live turn')).toBeInTheDocument()
    expect(screen.getAllByText('Stored reply')).toHaveLength(1)
    expect(screen.queryByText('Streaming reply')).not.toBeInTheDocument()
  })

  it('shows a queued line as a user bubble with a queued note', async () => {
    const user = userEvent.setup()
    // Hold the refresh after sending: the queued flag is transient until the API stores the line.
    let finishRefresh: (() => void) | undefined
    apiMock.getRoom.mockResolvedValueOnce(room).mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = () => resolve(room) }))
    apiMock.sendRoomMessage.mockResolvedValueOnce({ responders: ['bot_ada'], queued: true, ambiguous: false, message: message('mq', { text: 'also check the deploy' }) })
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    await user.click(screen.getByRole('combobox', { name: 'Message input' }))
    await user.keyboard('also check the deploy{Enter}')
    await waitFor(() => expect(within(log).getByText(/queued/i)).toBeInTheDocument())
    expect(within(log).getByText('also check the deploy')).toBeInTheDocument()
    finishRefresh?.()
  })

  it('shows the waiting row at once after a send, even when the room has not reported busy yet', async () => {
    const user = userEvent.setup()
    // The API answers before its turn sets `busy`, and the reload still sees an idle room.
    apiMock.sendRoomMessage.mockResolvedValueOnce({
      responders: ['bot_ada'], queued: false, ambiguous: false,
      message: message('m-sent', { text: 'hello', created_at: '2026-11-30T00:00:09Z' }),
    })
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    await user.click(screen.getByRole('combobox', { name: 'Message input' }))
    await user.keyboard('hello{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith('room_team', 'hello', expect.anything()))
    // The refresh has run and still found no reply: the wait must remain visible.
    await waitFor(() => expect(within(log).getByTestId('thinking')).toBeInTheDocument())
  })

  it('keeps a queued line as a user bubble after the refresh returns the API’s queued flag', async () => {
    const user = userEvent.setup()
    const queued = message('mq', { text: 'also check the deploy', queued: true, created_at: '2026-11-30T00:00:09Z' })
    apiMock.getRoom.mockResolvedValue({ ...room, busy: true })
    apiMock.listRoomMessages
      .mockResolvedValueOnce({ object: 'list', data: MESSAGES })
      .mockResolvedValue({ object: 'list', data: [...MESSAGES, queued] })
    apiMock.sendRoomMessage.mockResolvedValueOnce({
      responders: ['bot_ada'], queued: true, ambiguous: false,
      message: message('mq', { text: 'also check the deploy', created_at: '2026-11-30T00:00:09Z' }),
    })
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    await user.click(screen.getByRole('combobox', { name: 'Message input' }))
    await user.keyboard('also check the deploy{Enter}')
    await waitFor(() => expect(apiMock.listRoomMessages.mock.calls.length).toBeGreaterThanOrEqual(2))
    expect(within(log).getByText(/queued/i)).toBeInTheDocument()
    expect(within(log).getByText('also check the deploy')).toBeInTheDocument()
  })

  it('shows the owner line without an avatar or name', async () => {
    render(<BotRoom roomId="room_team" />)
    const log = await screen.findByRole('log')
    expect(within(log).getByText('Team, what did we ship?')).toBeInTheDocument()
    expect(within(log).queryByRole('img', { name: 'You' })).not.toBeInTheDocument()
    expect(within(log).queryByText('You')).not.toBeInTheDocument()
  })

  it('folds taken-back lines and goes back to one of yours', async () => {
    const user = userEvent.setup()
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [
      message('m1', { text: 'Old question', taken_back: true }),
      message('m2', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'Old answer', taken_back: true }),
      message('m3', { text: 'New question', created_at: '2026-11-30T00:01:00Z' }),
    ] })
    apiMock.roomRewindPreview.mockResolvedValue({ messages: 1, files: [], total: 0, can_restore: false, reason: null })
    render(<BotRoom roomId={room.id} />)
    await screen.findByText('New question')
    expect(screen.getByTestId('taken-back')).toHaveTextContent('2 messages taken back')
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.clear(screen.getByRole('textbox', { name: 'Edit message' }))
    await user.type(screen.getByRole('textbox', { name: 'Edit message' }), 'Better question{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith(room.id, 'Better question', expect.objectContaining({ rewind: { message_id: 'm3', restore_files: false } })))
  })

  it('sends a line through the room, not a private chat session', async () => {
    const user = userEvent.setup()
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('I shipped the renderer.')
    await user.click(screen.getByRole('combobox', { name: 'Message input' }))
    await user.keyboard('ping{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith('room_team', 'ping', expect.anything()))
  })

  it('follows the room bot’s saved session so a live turn can stream', async () => {
    render(<BotRoom roomId="room_team" />)
    await screen.findByText('I shipped the renderer.')
    await waitFor(() => expect(apiMock.listSessions).toHaveBeenCalledWith({ metadata: { room_id: 'room_team', bot_id: 'bot_ada' }, limit: 20 }))
    await waitFor(() => expect(live.sessions).toContain('sess_room_ada'))
  })

  it('follows a bot with no computer on record to where the server runs it (this computer), never a routine', async () => {
    const on = (id: string, metadata: Record<string, string>) => ({ id, agent: { model: 'test-model' }, metadata })
    apiMock.listSessions.mockResolvedValue({ object: 'list', data: [on('sess_routine', { schedule: 'true' }), on('sess_here', { bot_environment_id: 'env_this_computer' })] })
    render(<BotRoom roomId="room_team" />)
    await waitFor(() => expect(live.sessions).toContain('sess_here'))
    expect(live.sessions).not.toContain('sess_routine')
  })



  it('names a private room after its bot, whose chip opens the details', async () => {
    apiMock.getRoom.mockResolvedValue(dmRoom)
    render(<BotRoom roomId="room_dm_ada" />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Ada')
    expect(screen.getByRole('button', { name: 'Ada details' })).toBeInTheDocument()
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
    await user.click(screen.getByRole('combobox', { name: 'Message input' }))
    await user.keyboard('ping{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith('room_team', 'ping', expect.anything()))
    expect(roster.announce).toHaveBeenCalledTimes(1)
  })
})

describe('BotRoom with a coding run going', () => {
  it('keeps the composer usable and the run card last, above it, while the bot is free', async () => {
    apiMock.subagents.mockResolvedValue([{ id: 'sub_1', object: 'agent.subagent', session_id: 'sess_room_ada', status: 'active', run_status: 'running', provider: 'claude-code', name: 'Claude Code', created_at: 1, task: 'Add a login page' }])
    const user = userEvent.setup()
    render(<BotRoom roomId="room_team" />)
    const card = await screen.findByTestId('subagent-card')
    const earlier = await screen.findByText('I wrote the release notes.')
    expect(earlier.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const input = screen.getByRole('combobox', { name: 'Message input' })
    await user.type(input, 'what is on my calendar?{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith('room_team', 'what is on my calendar?', expect.anything()))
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

describe('BotRoom in the desktop app', () => {
  afterEach(() => { delete (window as unknown as { agentryHost?: unknown }).agentryHost })

  it('opens your screen in a chat with no message yet', async () => {
    ;(window as unknown as { agentryHost?: unknown }).agentryHost = { chooseFolder: vi.fn(), call: vi.fn(async () => undefined) }
    const providers = vi.spyOn(api, 'listSandboxProviders').mockResolvedValue({ object: 'list', data: [{ name: 'host' }] } as never)
    apiMock.getRoom.mockResolvedValue(dmRoom)
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [] })
    apiMock.listSessions.mockResolvedValue({ object: 'list', data: [] })
    render(<BotRoom roomId="room_dm_ada" />)
    const button = await screen.findByRole('button', { name: 'Screen' })
    await waitFor(() => expect(button).toBeEnabled())
    await userEvent.click(button)
    expect(await screen.findByTestId('screen-view')).toBeInTheDocument()
    providers.mockRestore()
  })
})
