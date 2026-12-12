// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/client'

const apiMock = vi.hoisted(() => ({ getBot: vi.fn(), listRooms: vi.fn(), createRoom: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})
const nav = vi.hoisted(() => ({ query: '' }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(nav.query) }))
vi.mock('@/ui/bots/BotRoom', () => ({ BotRoom: ({ roomId }: { roomId: string }) => <p>chat in {roomId}</p> }))

const { BotChat } = await import('@/ui/bots/BotChat')
const { openPrivateRoom, chatHref } = await import('@/ui/bots/room-navigation')

const bot = { id: 'bot_ada', name: 'Ada' } as never

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.getBot.mockResolvedValue(bot)
  apiMock.listRooms.mockResolvedValue({ object: 'list', data: [] })
  apiMock.createRoom.mockResolvedValue({ id: 'room_dm' })
})
afterEach(() => cleanup())

describe('BotChat', () => {
  it('creates the chat once when two callers open it together', async () => {
    const ids = await Promise.all([openPrivateRoom(bot, []), openPrivateRoom(bot, [])])
    expect(ids).toEqual(['room_dm', 'room_dm'])
    expect(apiMock.createRoom).toHaveBeenCalledTimes(1)
  })

  it('opens the latest chat, or the one in the address', async () => {
    const chat = (id: string, updated_at: string) => ({ id, kind: 'dm', member_bot_ids: ['bot_ada'], updated_at })
    apiMock.listRooms.mockResolvedValue({ object: 'list', data: [chat('room_old', '2026-12-01'), chat('room_new', '2026-12-02')] })
    render(<BotChat botId="bot_ada" />)
    expect(await screen.findByText('chat in room_new')).toBeInTheDocument()
    cleanup()
    nav.query = 'chat=room_old'
    render(<BotChat botId="bot_ada" />)
    expect(await screen.findByText('chat in room_old')).toBeInTheDocument()
    nav.query = ''
  })

  it('shows the bot’s chat, and an error instead of a spinner for an unknown bot', async () => {
    render(<BotChat botId="bot_ada" />)
    expect(await screen.findByText('chat in room_dm')).toBeInTheDocument()
    cleanup()
    apiMock.getBot.mockRejectedValue(new ApiError(404, 'resource_not_found', 'No bot with that id'))
    render(<BotChat botId="nope" />)
    expect(await screen.findByText('No bot with that id')).toBeInTheDocument()
    expect(chatHref('bot_ada', 'sess 1')).toBe('/bots/bot_ada?session=sess%201')
  })
})
