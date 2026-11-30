import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot, Room } from '@/api/types'

const apiMock = vi.hoisted(() => ({ createRoom: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { openPrivateRoom } = await import('@/ui/bots/room-navigation')

function bot(id: string): Bot {
  return {
    id, bot_id: id, object: 'bot', source_agent_id: null,
    name: id, description: null, handle: id, greeting: null, social_prompt: null,
    presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
  }
}

function room(id: string, kind: Room['kind'], member_bot_ids: string[]): Room {
  return {
    id, object: 'room', kind, name: null, responder_mode: 'mentions',
    lead_bot_id: member_bot_ids[0] ?? null, member_bot_ids, active_bot_id: null, busy: false,
    created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
  }
}

beforeEach(() => {
  apiMock.createRoom.mockReset()
  apiMock.createRoom.mockResolvedValue(room('room_new', 'dm', ['bot_b']))
})

describe('openPrivateRoom', () => {
  it('reuses the existing single-member DM', async () => {
    const id = await openPrivateRoom(bot('bot_a'), [room('room_a', 'dm', ['bot_a'])])
    expect(id).toBe('room_a')
    expect(apiMock.createRoom).not.toHaveBeenCalled()
  })

  it('creates a DM when none exists for that bot', async () => {
    const id = await openPrivateRoom(bot('bot_b'), [])
    expect(apiMock.createRoom).toHaveBeenCalledWith({ kind: 'dm', member_bot_ids: ['bot_b'] })
    expect(id).toBe('room_new')
  })

  it('does not reuse a group room that contains the bot', async () => {
    const id = await openPrivateRoom(bot('bot_b'), [room('room_group', 'group', ['bot_b', 'bot_a'])])
    expect(apiMock.createRoom).toHaveBeenCalledWith({ kind: 'dm', member_bot_ids: ['bot_b'] })
    expect(id).toBe('room_new')
  })
})
