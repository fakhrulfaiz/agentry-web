import { describe, expect, it } from 'vitest'
import type { Bot, Room, RoomMessage } from '@/api/types'
import { activeBot, handoffTargets, initialRoomState, roomReducer, selectLines } from '@/ui/bots/room-reducer'

const room: Room = {
  id: 'room_team', object: 'room', kind: 'group', name: 'Team',
  responder_mode: 'mentions', lead_bot_id: 'bot_ada', member_bot_ids: ['bot_ada', 'bot_bob', 'bot_cara'],
  active_bot_id: null, busy: false, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}

function bot(id: string, handle: string, scope: string[] | null = null): Bot {
  return {
    id, bot_id: id, object: 'bot', source_agent_id: null, name: handle, description: null,
    handle, greeting: null, social_prompt: null, presence: 'available', contact_scope: scope, created_at: 1, updated_at: 2,
  }
}

const BOTS = [bot('bot_ada', 'ada'), bot('bot_bob', 'bob'), bot('bot_cara', 'cara')]

function message(id: string, partial: Partial<RoomMessage> = {}): RoomMessage {
  return {
    id, object: 'room.message', room_id: room.id, author: { kind: 'you' }, role: 'user', text: 'hello',
    session_id: null, created_at: '2026-11-30T00:00:01Z', ...partial,
  }
}

function loaded() {
  return roomReducer(initialRoomState(), { type: 'loaded', room, messages: [], bots: BOTS })
}

describe('room reducer', () => {
  it('marks a queued line and keeps the bot id on a reply', () => {
    const queued = roomReducer(loaded(), { type: 'message', message: message('m1'), queued: true })
    expect(selectLines(queued).at(-1)).toMatchObject({ id: 'm1', queued: true, role: 'user' })

    const replied = roomReducer(queued, {
      type: 'message',
      message: message('m2', { author: { kind: 'bot', bot_id: 'bot_bob' }, role: 'assistant', text: 'On it' }),
    })
    expect(selectLines(replied).at(-1)).toMatchObject({ id: 'm2', author: { kind: 'bot', bot_id: 'bot_bob' }, text: 'On it' })
  })

  it('flips the active responder on handoff and records the transfer', () => {
    const withReply = roomReducer(loaded(), {
      type: 'message',
      message: message('m2', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'On it' }),
    })
    const next = roomReducer(withReply, { type: 'handoff', botId: 'bot_bob', note: 'take over' })
    expect(next.room?.active_bot_id).toBe('bot_bob')
    expect(activeBot(next)?.id).toBe('bot_bob')
    expect(selectLines(next).at(-1)).toMatchObject({ role: 'activity', text: expect.stringContaining('bob') })
  })

  it('offers only room members inside the acting bot’s contact scope', () => {
    const scoped = roomReducer(initialRoomState(), {
      type: 'loaded', room, bots: [bot('bot_ada', 'ada', ['bot_bob']), bot('bot_bob', 'bob'), bot('bot_cara', 'cara'), bot('bot_dan', 'dan')],
      messages: [],
    })
    expect(handoffTargets(scoped).map((b) => b.id)).toEqual(['bot_bob'])
  })

  it('does not repeat a stored reply when its session replays the same item', () => {
    const withStored = roomReducer(loaded(), {
      type: 'message',
      message: message('m2', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'Saved', session_id: 'sess_1', item_id: 'item_1' }),
    })

    const next = roomReducer(withStored, {
      type: 'live', sessionId: 'sess_1', botId: 'bot_ada',
      views: [{ kind: 'assistant', id: 'item_1', text: 'Saved', streaming: false }],
    })

    expect(selectLines(next).filter((line) => line.role === 'assistant')).toHaveLength(1)
    expect(selectLines(next).at(-1)).toMatchObject({ id: 'm2', text: 'Saved' })
  })

  it('replaces a live reply when the stored form of the same item arrives', () => {
    const withLive = roomReducer(loaded(), {
      type: 'live', sessionId: 'sess_1', botId: 'bot_ada',
      views: [{ kind: 'assistant', id: 'item_2', text: 'Streaming', streaming: true }],
    })

    const next = roomReducer(withLive, {
      type: 'message',
      message: message('m3', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'Saved', session_id: 'sess_1', item_id: 'item_2' }),
    })

    expect(selectLines(next).filter((line) => line.role === 'assistant')).toHaveLength(1)
    expect(selectLines(next).at(-1)).toMatchObject({ id: 'm3', text: 'Saved' })
  })

  it('merges live assistant items into the transcript by session id without duplicating them', () => {
    const withStored = roomReducer(loaded(), {
      type: 'message',
      message: message('m2', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'Saved', session_id: 'sess_1' }),
    })
    const next = roomReducer(withStored, { type: 'live', sessionId: 'sess_1', botId: 'bot_ada', views: [{ kind: 'assistant', id: 'live_1', text: 'Streaming', streaming: true }] })
    expect(selectLines(next).at(-1)).toMatchObject({ session_id: 'sess_1', author: { kind: 'bot', bot_id: 'bot_ada' }, text: 'Streaming', role: 'assistant' })
    const again = roomReducer(next, { type: 'live', sessionId: 'sess_1', botId: 'bot_ada', views: [{ kind: 'assistant', id: 'live_1', text: 'Streaming', streaming: true }] })
    expect(selectLines(again).filter((line) => line.id === 'live:sess_1:live_1')).toHaveLength(1)
  })
})
