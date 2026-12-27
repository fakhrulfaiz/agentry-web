// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot, Room } from '@/api/types'

const nav = vi.hoisted(() => ({ push: vi.fn(), pathname: '/bots', query: '' }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push }), usePathname: () => nav.pathname, useSearchParams: () => new URLSearchParams(nav.query) }))
const apiMock = vi.hoisted(() => ({ createRoom: vi.fn(), listRooms: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})
const roster = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('@/ui/bots/use-bot-roster', () => ({ useBotRoster: () => roster.value }))
vi.mock('@/problems/use-problems', () => ({ useProblems: () => ({ problems: [] }) }))

const { BotChats } = await import('@/ui/bots/BotChats')
const { BotsPanel } = await import('@/ui/bots/BotsPanel')
const { PluginsPanel } = await import('@/ui/shell/panels/PluginsPanel')

const ada = { id: 'bot_ada', bot_id: 'bot_ada', object: 'bot', source_agent_id: null, name: 'Ada', description: 'Writes', handle: 'ada', greeting: null, social_prompt: null, presence: 'available', contact_scope: null, created_at: 1, updated_at: 2 } as Bot
const room = (id: string, name: string): Room => ({ id, object: 'room', kind: 'dm', name, member_bot_ids: ['bot_ada'], busy: false, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' })

beforeEach(() => {
  Object.assign(nav, { pathname: '/bots', query: '' })
  nav.push.mockReset()
  apiMock.createRoom.mockReset().mockResolvedValue(room('r3', 'x'))
  apiMock.listRooms.mockReset().mockResolvedValue({ object: 'list', data: [room('r1', 'Plan the trip'), room('r2', 'Write a post')] })
  roster.value = { bots: [ada], departments: [], rooms: [room('r1', 'Plan the trip'), room('r2', 'Write a post')], statusByRoomId: {}, lastAtByRoomId: {}, routineByBotId: {}, needs: [], computers: [], loaded: true, error: null, refresh: async () => {} }
})
afterEach(() => cleanup())
const identity = { owner: 'you', roles: [], displayName: 'You' }

describe('the Bots panel', () => {
  it('lists the bots and nothing of their settings or chats', () => {
    nav.pathname = '/bots/bot_ada'
    render(<BotsPanel identity={identity} />)
    expect(screen.getByRole('link', { name: /Ada/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('link', { name: 'Overview' })).toBeInTheDocument()
    expect(screen.queryByText('Plan the trip')).not.toBeInTheDocument()
  })
})

describe('a bot\'s chats in its own panel', () => {
  it('marks the open one and starts another', async () => {
    Object.assign(nav, { pathname: '/bots/bot_ada', query: 'chat=r2' })
    render(<BotChats botId="bot_ada" />)
    expect(await screen.findByRole('link', { name: /Write a post/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('link', { name: /Plan the trip/ })).toHaveAttribute('href', '/bots/bot_ada?chat=r1')
    await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/bots/bot_ada?chat=r3'))
  })
})

describe('the Apps panel in Bot mode', () => {
  it('reaches Connect agents without leaving Bot mode', () => {
    Object.assign(nav, { pathname: '/bots/apps', query: 'tab=connect-agents' })
    render(<PluginsPanel identity={identity} />)
    const row = screen.getByRole('link', { name: 'Connect agents' })
    expect(row).toHaveAttribute('href', '/bots/apps?tab=connect-agents')
    expect(row).toHaveAttribute('aria-current', 'true')
  })
})
