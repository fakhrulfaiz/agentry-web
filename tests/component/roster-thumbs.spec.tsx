// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Bot, BotComputer, Room } from '@/api/types'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))
const apiMock = vi.hoisted(() => ({
  listBots: vi.fn(), listRooms: vi.fn(), listRoomMessages: vi.fn(), getSession: vi.fn(),
  listSessions: vi.fn(), listBotComputers: vi.fn(), listBotDepartments: vi.fn(), listSchedules: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { BotSidebarRoster } = await import('@/ui/bots/BotSidebarRoster')
const { noteScreen } = await import('@/ui/bots/bot-screen')
const { botPanel } = await import('@/ui/bots/panel-store')
const { chatHref } = await import('@/ui/bots/room-navigation')
const { resetBotRosterCache } = await import('@/ui/bots/use-bot-roster')

const names = ['Ada', 'Bob', 'Cy', 'Di']
const bots: Bot[] = names.map((name, index) => ({
  id: `bot_${index}`, bot_id: `bot_${index}`, object: 'bot', source_agent_id: null, name, description: null, handle: name.toLowerCase(),
  greeting: null, social_prompt: null, presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
}))
const rooms: Room[] = bots.map((bot, index) => ({
  id: `room_${index}`, object: 'room', kind: 'dm', name: null, member_bot_ids: [bot.id], busy: true,
  created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}))
const computers: BotComputer[] = bots.map((bot, index) => ({
  bot_id: bot.id, kind: 'desktop', environment_id: `env_${index}`, name: null, place: null, state: 'ready',
}))

afterEach(() => cleanup())

describe('roster live screens', () => {
  it('shows at most three, for working bots with a ready desktop that is not already on the page', async () => {
    resetBotRosterCache()
    apiMock.listBots.mockResolvedValue({ object: 'list', data: bots })
    apiMock.listRooms.mockResolvedValue({ object: 'list', data: rooms })
    apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [] })
    apiMock.listBotComputers.mockResolvedValue({ object: 'list', data: computers })
    apiMock.listBotDepartments.mockResolvedValue({ object: 'list', data: [] })
    apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [] })
    apiMock.listSessions.mockResolvedValue({ object: 'list', data: [] })
    render(<BotSidebarRoster pathname={chatHref('bot_1')} isCollapsed={false} />)
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Watch .* screen$/ }).length).toBeGreaterThan(0))
    expect(screen.getAllByRole('button', { name: /^Watch .* screen$/ })).toHaveLength(3)
    // Ada works in a window of the person's computer; Bob's screen is open beside his chat.
    act(() => { noteScreen('bot_0', true); botPanel.open('watch') })
    expect(screen.getAllByRole('button', { name: /^Watch .* screen$/ }).map((one) => one.getAttribute('aria-label'))).toEqual(['Watch Cy’s screen', 'Watch Di’s screen'])
  })
})
