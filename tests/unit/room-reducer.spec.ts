import { describe, expect, it } from 'vitest'
import type { Bot, Room, RoomMessage } from '@/api/types'
import { activeBot, initialRoomState, roomReducer, selectLines } from '@/ui/bots/room-reducer'
import type { MessageView } from '@/chat/reducer'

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
    // A line still waiting stays below the bot's newest reply.
    expect(selectLines(replied).map((line) => line.id)).toEqual(['m2', 'm1'])
    expect(selectLines(replied)[0]).toMatchObject({ author: { kind: 'bot', bot_id: 'bot_bob' }, text: 'On it' })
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

  it('keeps the bot’s progress line above its stored reply, once', () => {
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
    expect(selectLines(replayed).map((line) => line.text)).toEqual(['Opening the Terminal.', 'Both are done.'])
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

describe('a working bot', () => {
  const reply = (id: string, itemId: string, text: string) => message(id, { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text, session_id: 's1', item_id: itemId })
  const say = (id: string, text: string) => ({ kind: 'assistant' as const, id, text, streaming: false })
  const click = (id: string) => ({ kind: 'tool' as const, id, callId: id, name: 'browser_click', args: {}, status: 'done' as const })
  const views = [say('i1', 'I will open the site.\n\n'), say('i2', '\n\n'), click('t1'), say('i3', '\n\n'), click('t2'), say('i4', 'Signing in.')]
  const live = (state: ReturnType<typeof loaded>) => roomReducer(state, { type: 'live', sessionId: 's1', botId: 'bot_ada', views })
  const shown = (state: ReturnType<typeof loaded>, showSteps = true) => selectLines(state, { showSteps }).map((line) => line.steps ? `${line.steps.length} steps` : line.text)

  it('hides its tool steps unless they are asked for', () => {
    expect(shown(live(loaded()), false)).toEqual(['I will open the site.', 'Signing in.'])
  })

  it('keeps a stopped turn above the Stop note', () => {
    const stopped = message('n1', { role: 'activity', text: 'Stopped the current turn.' })
    const state = live(roomReducer(loaded(), { type: 'loaded', room, bots: BOTS, messages: [stopped] }))
    expect(shown(state, false)).toEqual(['I will open the site.', 'Signing in.', 'Stopped the current turn.'])
  })

  it('shows its progress lines and folds the steps between them, with no blank ones', () => {
    expect(shown(live(loaded()))).toEqual(['I will open the site.', '2 steps', 'Signing in.'])
    // The step in progress is the working row's job, not a line of its own.
    const busy = roomReducer(loaded(), { type: 'live', sessionId: 's1', botId: 'bot_ada', views: [...views, { ...click('t3'), status: 'running' as const }] })
    expect(shown(busy)).toEqual(['I will open the site.', '2 steps', 'Signing in.'])
  })

  it('keeps them through a reload, and once the answer is stored', () => {
    const earlier = reply('a0', 'i0', 'Earlier answer')
    const withHistory = roomReducer(loaded(), { type: 'loaded', room, bots: BOTS, messages: [earlier] })
    const reloaded = roomReducer(live(withHistory), { type: 'loaded', room, bots: BOTS, messages: [earlier] })
    expect(shown(reloaded)).toEqual(['Earlier answer', 'I will open the site.', '2 steps', 'Signing in.'])
    const done = roomReducer(reloaded, { type: 'loaded', room, bots: BOTS, messages: [earlier, reply('a1', 'i4', 'Signing in.')] })
    expect(shown(done)).toEqual(['Earlier answer', 'I will open the site.', '2 steps', 'Signing in.'])
  })

  describe('when you write while it works', () => {
    const you = (id: string, text: string) => message(id, { text })
    const asked = (id: string, text: string) => ({ kind: 'user' as const, id, text })
    const stop = (id: string) => message(id, { role: 'activity', text: 'Stopped the current turn.' })
    const at = (lines: RoomMessage[], views: MessageView[], busy: boolean) => {
      const state = roomReducer(loaded(), { type: 'loaded', room: { ...room, busy }, bots: BOTS, messages: lines })
      return shown(roomReducer(state, { type: 'live', sessionId: 's1', botId: 'bot_ada', views }), false)
    }

    it('keeps a stopped turn under its line when the next one runs after Stop', () => {
      const views = [asked('u1', 'update it'), say('a', 'Looking for the button.'), asked('u2', 'never mind'), say('b', 'Okay.')]
      expect(at([you('m1', 'update it'), you('m2', 'never mind'), stop('n1')], views, true))
        .toEqual(['update it', 'Looking for the button.', 'never mind', 'Stopped the current turn.', 'Okay.'])
    })

    it('matches lines that ran together as one turn by the newest of them', () => {
      const r1 = message('r1', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: 'Done.', session_id: 's1', item_id: 'i1', reply_to: 'm1' })
      const views = [asked('u1', 'one'), say('i1', 'Done.'), asked('u2', 'two\nthree'), say('b', 'Working on both.')]
      expect(at([you('m1', 'one'), r1, you('m2', 'two'), you('m3', 'three'), stop('n1')], views, false))
        .toEqual(['one', 'Done.', 'two', 'three', 'Working on both.', 'Stopped the current turn.'])
    })

    it('puts a failed turn’s work above the line saying it failed', () => {
      const failed = message('f1', { author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'activity', text: 'Ada could not finish this turn: boom', reply_to: 'm1' })
      expect(at([you('m1', 'go'), failed], [asked('u1', 'go'), say('a', 'Starting.')], false))
        .toEqual(['go', 'Starting.', 'Ada could not finish this turn: boom'])
    })
  })

  it('says a repeated notice once', () => {
    const stopped = (id: string) => message(id, { role: 'activity', text: 'Stopped the current turn.' })
    const state = roomReducer(loaded(), { type: 'loaded', room, bots: BOTS, messages: [stopped('n1'), stopped('n2')] })
    expect(shown(state)).toEqual(['Stopped the current turn.'])
  })
})
