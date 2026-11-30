import { describe, expect, it } from 'vitest'
import type { Bot, BotPresence, Room, RoomMessage } from '@/api/types'
import { approvalsIn, botStatusLabel, roomStatus, type RoomStatusInput } from '@/ui/bots/room-status'

const room: Room = {
  id: 'room_team', object: 'room', owner_id: 'owner', kind: 'group', name: 'Team',
  responder_mode: 'mentions', lead_bot_id: 'bot_ada', member_bot_ids: ['bot_ada', 'bot_bob'],
  active_bot_id: 'bot_ada', busy: false, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}

function input(patch: Partial<RoomStatusInput> = {}): RoomStatusInput {
  return { busy: room.busy, queued: 0, needsYou: false, activePresence: 'available', ...patch }
}

function bot(presence: BotPresence): Bot {
  return {
    id: 'bot_ada', bot_id: 'bot_ada', object: 'bot', owner_id: 'owner', source_agent_id: null,
    name: 'Ada', description: null, handle: 'ada', greeting: null, social_prompt: null,
    presence, contact_scope: null, created_at: 1, updated_at: 2,
  }
}

function approval(): RoomMessage {
  return {
    id: 'm1', object: 'room.message', room_id: room.id, author: { kind: 'bot', bot_id: 'bot_ada' },
    role: 'approval', text: 'Allow git push? (a1)', session_id: 'sess_1', created_at: '2026-11-30T00:00:01Z',
  }
}

describe('room status', () => {
  it('shows queued while a working bot has lines waiting', () => {
    expect(roomStatus(input({ busy: true, queued: 2, activePresence: 'working' }))).toBe('queued')
  })

  it('shows needs you before queued when an approval is unanswered', () => {
    expect(roomStatus(input({ busy: true, queued: 1, needsYou: true, activePresence: 'working' }))).toBe('needs you')
  })

  it('shows paused when the active bot is paused, and working without a queue', () => {
    expect(roomStatus(input({ activePresence: 'paused' }))).toBe('paused')
    expect(roomStatus(input({ busy: true, activePresence: 'working' }))).toBe('working')
    expect(roomStatus(input())).toBe('available')
  })

  it('reads an unanswered approval from a room transcript', () => {
    expect(approvalsIn([approval()])).toEqual([{ sessionId: 'sess_1', actionId: 'a1', prompt: 'Allow git push?' }])
    expect(approvalsIn([])).toEqual([])
  })

  it('labels a bot row from its presence', () => {
    expect(botStatusLabel(bot('needs_you').presence)).toBe('needs you')
    expect(botStatusLabel(bot('working').presence)).toBe('working')
    expect(botStatusLabel(bot('paused').presence)).toBe('paused')
    expect(botStatusLabel(bot('available').presence)).toBe('available')
  })
})
