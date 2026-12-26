// @vitest-environment jsdom
/** The Ask Agentry drawer with bots on is the crowned bot's own chat. */
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot, Room, RoomMessage } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  getRoom: vi.fn(), listRooms: vi.fn(), createRoom: vi.fn(), listRoomMessages: vi.fn(), listBots: vi.fn(), listSessions: vi.fn(),
  sendRoomMessage: vi.fn(), stopRoom: vi.fn(), subagents: vi.fn(), listBotReplays: vi.fn(), uploadFile: vi.fn(),
}))
const nav = vi.hoisted(() => ({ query: '' }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(nav.query),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { AskAgentryLauncher } = await import('@/ui/shell/AskAgentryLauncher')
const { AgentryDrawerChat } = await import('@/ui/bots/AgentryDrawerChat')
const { askAgentryStore } = await import('@/ui/shell/ask-agentry-store')

const agentry = { id: 'agentry_bot', bot_id: 'agentry_bot', object: 'bot', source_agent_id: null, name: 'Agentry', description: null, handle: 'agentry', greeting: "Hi, I'm Agentry.", social_prompt: null, presence: 'available', contact_scope: null, crowned: true, created_at: 1, updated_at: 1 } as Bot
const chat = (id: string, at: string, place?: 'app'): Room => ({ ...(place === undefined ? {} : { place }), id, object: 'room', kind: 'dm', name: null, member_bot_ids: ['agentry_bot'], busy: false, created_at: at, updated_at: at })
const said = (id: string, partial: Partial<RoomMessage> = {}): RoomMessage => ({ id, object: 'room.message', room_id: 'room_new', author: { kind: 'you' }, role: 'user', text: 'hello', session_id: null, created_at: '2026-12-24T00:00:01Z', ...partial })

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  nav.query = ''
  apiMock.listBots.mockResolvedValue({ object: 'list', data: [agentry] })
  apiMock.listRooms.mockResolvedValue({ object: 'list', data: [chat('room_old', '2026-12-01T00:00:00Z', 'app'), chat('room_new', '2026-12-23T00:00:00Z', 'app'), chat('room_telegram', '2026-12-24T00:00:00Z')] })
  apiMock.getRoom.mockImplementation(async (id: string) => chat(id, '2026-12-24T00:00:00Z'))
  apiMock.listRoomMessages.mockImplementation(async (id: string) => ({ object: 'list', data: id === 'room_new' ? [said('m1', { text: 'from before' })] : [] }))
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listBotReplays.mockResolvedValue({ object: 'list', data: [] })
  apiMock.createRoom.mockResolvedValue(chat('room_made', '2026-12-24T00:01:00Z'))
  apiMock.sendRoomMessage.mockImplementation(async (_id: string, text: string) => ({ responders: ['agentry_bot'], queued: false, ambiguous: false, message: said('m2', { text }) }))
  window.history.pushState(null, '', '/workflows/wf_1')
  askAgentryStore.reset()
})
afterEach(() => { askAgentryStore.close(); cleanup() })

async function openDrawer() {
  render(<><h1>Invoices</h1><AskAgentryLauncher Chat={AgentryDrawerChat} /></>)
  askAgentryStore.open()
  expect(await screen.findByText('from before')).toBeInTheDocument()
}

describe('Ask Agentry with bots on', () => {
  it('shows the latest Agentry chat of the button, not a newer one from Telegram, and sends each line with the page it was sent from', async () => {
    nav.query = 'session=sess_of_the_page'
    await openDrawer()
    expect(screen.getByRole('link', { name: 'Open full chat', hidden: true })).toHaveAttribute('href', '/bots/agentry_bot?chat=room_new')
    const box = await screen.findByRole('textbox', { hidden: true })
    await userEvent.type(box, 'fix this{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith('room_new', 'fix this', { files: undefined, page: { path: '/workflows/wf_1', title: 'Invoices' } }))
  })

  it('leaves the page out once it is taken off', async () => {
    await openDrawer()
    await userEvent.click(await screen.findByRole('button', { name: /remove invoices/i, hidden: true }))
    await userEvent.type(await screen.findByRole('textbox', { hidden: true }), 'hello{Enter}')
    await waitFor(() => expect(apiMock.sendRoomMessage).toHaveBeenCalledWith('room_new', 'hello', { files: undefined, page: undefined }))
  })

  it('New chat starts another chat with the bot, not one per press', async () => {
    await openDrawer()
    const button = screen.getByRole('button', { name: 'New chat', hidden: true })
    await userEvent.click(button)
    await waitFor(() => expect(apiMock.getRoom).toHaveBeenCalledWith('room_made'))
    expect(apiMock.createRoom).toHaveBeenCalledWith({ member_bot_ids: ['agentry_bot'], place: 'app' })
    await userEvent.click(button)
    await waitFor(() => expect(apiMock.listRoomMessages.mock.calls.filter(([id]) => id === 'room_made').length).toBeGreaterThan(1))
    expect(apiMock.createRoom).toHaveBeenCalledOnce()
  })
})
