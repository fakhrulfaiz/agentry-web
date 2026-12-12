import { describe, expect, it } from 'vitest'
import type { Bot, Room, RoomMessage } from '@/api/types'
import { activeBot, initialRoomState, roomReducer, selectLines } from '@/ui/bots/room-reducer'

const room: Room = {
  id: 'room_team', object: 'room', kind: 'dm', name: 'Team',
  member_bot_ids: ['bot_ada', 'bot_bob', 'bot_cara'],
  busy: false, created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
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



  it('keeps the API’s conversation order and queued flag after a reload', () => {
    const state = roomReducer(initialRoomState(), {
      type: 'loaded', room, bots: BOTS, messages: [
        message('u1', { text: 'first' }),
        message('a1', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'answer' }),
        message('u2', { text: 'follow-up', queued: true }),
      ],
    })

    expect(selectLines(state).map((line) => line.text)).toEqual(['first', 'answer', 'follow-up'])
    expect(selectLines(state).at(-1)).toMatchObject({ id: 'u2', queued: true })
  })

  it('places the live turn above a follow-up that is still queued', () => {
    const state = roomReducer(initialRoomState(), {
      type: 'loaded', room, bots: BOTS, messages: [
        message('u1', { text: 'first' }),
        message('u2', { text: 'follow-up', queued: true }),
      ],
    })
    const next = roomReducer(state, {
      type: 'live', sessionId: 'sess_1', botId: 'bot_ada',
      views: [{ kind: 'assistant', id: 'item_1', text: 'answer', streaming: false }],
    })

    expect(selectLines(next).map((line) => line.text)).toEqual(['first', 'answer', 'follow-up'])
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

  it('drops a finished turn’s narration once its reply is stored, and does not bring it back from the stream', () => {
    const narration = [
      { kind: 'assistant' as const, id: 'item_1', text: 'Opening the Terminal.', streaming: false },
      { kind: 'assistant' as const, id: 'item_2', text: 'Both are done.', streaming: false },
    ]
    const working = roomReducer(loaded(), { type: 'live', sessionId: 'sess_1', botId: 'bot_ada', views: narration })
    expect(selectLines(working).map((line) => line.text)).toEqual(['Opening the Terminal.', 'Both are done.'])

    const stored = roomReducer(working, {
      type: 'message',
      message: message('m3', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'Both are done.', session_id: 'sess_1', item_id: 'item_2' }),
    })
    const replayed = roomReducer(stored, { type: 'live', sessionId: 'sess_1', botId: 'bot_ada', views: narration })
    expect(selectLines(replayed).map((line) => line.text)).toEqual(['Both are done.'])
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
