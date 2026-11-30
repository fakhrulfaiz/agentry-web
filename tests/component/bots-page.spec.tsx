// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot, Room } from '@/api/types'

const nav = vi.hoisted(() => ({ pathname: '/bots', push: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, refresh: vi.fn(), replace: vi.fn() }),
}))

const apiMock = vi.hoisted(() => ({ listBots: vi.fn(), listRooms: vi.fn(), listRoomMessages: vi.fn(), getSession: vi.fn(), createRoom: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { BotsPage } = await import('@/ui/bots/BotsPage')

function bot(id: string, name: string, handle: string): Bot {
  return {
    id, bot_id: id, object: 'bot', source_agent_id: `agent_${id}`,
    name, description: `${name} helps with the team`, handle, greeting: `Hi from ${name}`,
    social_prompt: null, presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
  }
}

function room(id: string, kind: Room['kind'], name: string | null, memberBotIds: string[]): Room {
  return {
    id, object: 'room', kind, name, responder_mode: 'mentions', lead_bot_id: null,
    member_bot_ids: memberBotIds, active_bot_id: null, busy: false,
    created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
  }
}

const BOTS = [bot('bot_ada', 'Ada', 'ada'), bot('bot_bob', 'Bob', 'bob')]
const ROOMS = [room('room_team', 'group', 'Team', ['bot_ada', 'bot_bob']), room('room_ada', 'dm', null, ['bot_ada'])]

beforeEach(() => {
  nav.pathname = '/bots'
  nav.push.mockReset()
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listBots.mockResolvedValue({ object: 'list', data: BOTS })
  apiMock.listRooms.mockResolvedValue({ object: 'list', data: ROOMS })
  apiMock.listRoomMessages.mockResolvedValue({ object: 'list', data: [] })
  apiMock.getSession.mockResolvedValue({ id: 'sess_1', status: 'idle', required_actions: [] })
  apiMock.createRoom.mockResolvedValue(room('room_new', 'dm', null, ['bot_bob']))
})
afterEach(() => cleanup())

describe('Bots overview', () => {
  it('lists bot contacts only, under one quiet heading', async () => {
    render(<BotsPage />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Bot' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Your bots' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Rooms' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Talk to Bob' })).toBeInTheDocument()
  })

  it('opens a contact’s own chat', async () => {
    render(<BotsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Talk to Ada' }))
    expect(nav.push).toHaveBeenCalledWith('/bots/bot_ada')
    expect(apiMock.createRoom).not.toHaveBeenCalled()
  })

  it('shows a message when there are no bots yet', async () => {
    apiMock.listBots.mockResolvedValue({ object: 'list', data: [] })
    apiMock.listRooms.mockResolvedValue({ object: 'list', data: [] })
    render(<BotsPage />)
    expect(await screen.findByText('No bots yet.')).toBeInTheDocument()
  })
})
