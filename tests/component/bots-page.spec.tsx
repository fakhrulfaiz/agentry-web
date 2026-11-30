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
    id, bot_id: id, object: 'bot', owner_id: 'owner', source_agent_id: `agent_${id}`,
    name, description: `${name} helps with the team`, handle, greeting: `Hi from ${name}`,
    social_prompt: null, presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
  }
}

function room(id: string, kind: Room['kind'], name: string | null, memberBotIds: string[]): Room {
  return {
    id, object: 'room', owner_id: 'owner', kind, name, responder_mode: 'mentions', lead_bot_id: null,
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
  it('lists bot contacts and rooms with a Talk to action on each contact', async () => {
    render(<BotsPage />)
    expect(await screen.findByRole('button', { name: 'Talk to Ada' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Talk to Bob' })).toBeInTheDocument()
    expect(screen.getByText('@ada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Team' })).toHaveAttribute('href', '/bots/rooms/room_team')
  })

  it('opens the existing 1:1 room when a contact is already in one', async () => {
    render(<BotsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Talk to Ada' }))
    expect(nav.push).toHaveBeenCalledWith('/bots/rooms/room_ada')
    expect(apiMock.createRoom).not.toHaveBeenCalled()
  })

  it('creates a 1:1 room before opening it when the contact has none', async () => {
    render(<BotsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Talk to Bob' }))
    expect(apiMock.createRoom).toHaveBeenCalledWith({ kind: 'dm', member_bot_ids: ['bot_bob'] })
    expect(nav.push).toHaveBeenCalledWith('/bots/rooms/room_new')
  })

  it('shows a message when there are no bots or rooms yet', async () => {
    apiMock.listBots.mockResolvedValue({ object: 'list', data: [] })
    apiMock.listRooms.mockResolvedValue({ object: 'list', data: [] })
    render(<BotsPage />)
    expect(await screen.findByText('No bots yet.')).toBeInTheDocument()
    expect(screen.getByText('No rooms yet.')).toBeInTheDocument()
  })
})
