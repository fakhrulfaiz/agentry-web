// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '@/api/types'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))
const apiMock = vi.hoisted(() => ({
  listBots: vi.fn(), listRooms: vi.fn(), listRoomMessages: vi.fn(), getSession: vi.fn(),
  listSessions: vi.fn(), listBotComputers: vi.fn(), listBotDepartments: vi.fn(), listSchedules: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { BotSidebarRoster } = await import('@/ui/bots/BotSidebarRoster')
const { resetBotRosterCache } = await import('@/ui/bots/use-bot-roster')

const bots: Bot[] = ['Ada', 'Bob', 'Cy'].map((name, index) => ({
  id: `bot_${index}`, bot_id: `bot_${index}`, object: 'bot', source_agent_id: null, name, description: null, handle: name.toLowerCase(),
  greeting: null, social_prompt: null, presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
}))

beforeEach(() => {
  window.localStorage.clear()
  resetBotRosterCache()
  apiMock.listBots.mockResolvedValue({ object: 'list', data: bots })
  apiMock.listRooms.mockResolvedValue({
    object: 'list',
    data: bots.map((bot, index) => ({ id: `room_${index}`, object: 'room', kind: 'dm', name: null, member_bot_ids: [bot.id], busy: index === 0, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z' })),
  })
  for (const fn of [apiMock.listRoomMessages, apiMock.listBotComputers, apiMock.listBotDepartments, apiMock.listSchedules, apiMock.listSessions]) fn.mockResolvedValue({ object: 'list', data: [] })
})
afterEach(() => cleanup())

describe('roster compact view and folded sections', () => {
  it('shows one line per bot, with the details in a tooltip, when compact is remembered', async () => {
    window.localStorage.setItem('agentry.choice.bot-roster-density', 'compact')
    render(<BotSidebarRoster pathname="/bots" isCollapsed={false} />)
    await waitFor(() => expect(screen.getAllByRole('link', { name: /Ada|Bob|Cy/ })).toHaveLength(3))
    expect(screen.queryAllByRole('button', { name: /^Actions for/ })).toHaveLength(0)
  })

  it('marks the avatar of a bot whose brain is an agent, in every shape of the list', async () => {
    apiMock.listBots.mockResolvedValue({ object: 'list', data: bots.map((bot, index) => index === 0 ? { ...bot, brain: { tool: 'claude-code' } } : bot) })
    for (const collapsed of [false, true]) {
      render(<BotSidebarRoster pathname="/bots" isCollapsed={collapsed} />)
      expect(await screen.findAllByRole('img', { name: 'Brain: Claude Code' })).toHaveLength(1)
      cleanup()
    }
    window.localStorage.setItem('agentry.choice.bot-roster-density', 'compact')
    render(<BotSidebarRoster pathname="/bots" isCollapsed={false} />)
    expect(await screen.findAllByRole('img', { name: 'Brain: Claude Code' })).toHaveLength(1)
  })

  it('shows the count and the working mark on a folded section', async () => {
    window.localStorage.setItem('agentry_bot_folded:bots', '1')
    render(<BotSidebarRoster pathname="/bots" isCollapsed={false} />)
    const header = await screen.findByRole('button', { name: /Bots/ })
    await waitFor(() => expect(header).toHaveTextContent('3'))
    expect(header.querySelector('[aria-label="Working"]')).not.toBeNull()
    expect(screen.queryByText('Ada')).toBeNull()
  })
})
