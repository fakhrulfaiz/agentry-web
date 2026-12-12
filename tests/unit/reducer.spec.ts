import { describe, expect, it } from 'vitest'
import type { OAIAgentSession, OAIRequiredAction, OAISessionEvent, OAITurn, StoredSessionItem } from '@/api/types'
import {
  applyEvent,
  applyItems,
  appendLocalUserMessage,
  initialState,
  isAtOrBefore,
  type ConversationState,
  type MessageView,
} from '@/chat/reducer'
import twoTurns from '../fixtures/two-turns.json'
import approvalTurn from '../fixtures/approval-turn.json'

interface Frame {
  id?: string
  event: OAISessionEvent
}

// Both fixtures follow the real backend: the stream has assistant messages only; the rest is in `items`.
const TWO_TURNS = twoTurns as unknown as { sessionId: string; historyThrough: number; frames: Frame[]; items: StoredSessionItem[] }
const APPROVAL = approvalTurn as unknown as { sessionId: string; frames: Frame[]; items: StoredSessionItem[] }
/** Turn 1's items: the user message, its reasoning and the reply. */
const TURN1_ITEMS = TWO_TURNS.items.slice(0, 3)
const SID = TWO_TURNS.sessionId

function fold(frames: Frame[], s: ConversationState = initialState(SID)): ConversationState {
  return frames.reduce(applyEvent, s)
}

function session(status: OAIAgentSession['status'], required_actions: OAIRequiredAction[] = []): OAIAgentSession {
  const first = TWO_TURNS.frames[0].event as Extract<OAISessionEvent, { session: OAIAgentSession }>
  return { ...first.session, status, required_actions }
}

function turn(status: OAITurn['status'], error: OAITurn['error'] = null): OAITurn {
  return { id: 'turn_9', object: 'agent.session.turn', session_id: SID, agent_id: 'a', status, created_at: 1, error }
}

const kinds = (s: ConversationState) => s.items.map((v) => v.kind)

describe('conversation reducer', () => {
  it('starts empty and idle', () => {
    expect(initialState('s1')).toMatchObject({ sessionId: 's1', status: 'idle', items: [], lastEventId: null })
  })

  it('concatenates text deltas into one streaming assistant message, finalized when the turn completes', () => {
    const frames = TWO_TURNS.frames.slice(0, TWO_TURNS.historyThrough)
    const lastDelta = frames.findLastIndex((f) => f.event.type === 'agent.session.turn.output_text.delta')
    const mid = fold(frames.slice(0, lastDelta + 1))
    const streaming = mid.items.filter((v) => v.kind === 'assistant')
    expect(streaming).toEqual([{ kind: 'assistant', id: 'item_msg_4', text: 'Hello, world!', streaming: true }])
    expect(mid.status).toBe('in_progress')

    const done = fold(frames)
    expect(done.items).toEqual([{ kind: 'assistant', id: 'item_msg_4', text: 'Hello, world!', streaming: false }])
    expect(done.status).toBe('idle')
    // The items add what this (older) stream did not carry.
    const refreshed = applyItems(done, TURN1_ITEMS)
    expect(refreshed.items).toEqual([
      { kind: 'user', id: 'item_msg_3', text: 'Say hello' },
      { kind: 'reasoning', id: 'item_reason_4', text: 'The user wants a greeting.', streaming: false },
      { kind: 'assistant', id: 'item_msg_4', text: 'Hello, world!', streaming: false },
    ])
    expect(done.lastEventId).toBe(String(TWO_TURNS.historyThrough))
  })

  it('finalizes a streaming message when the turn completes without an item.done', () => {
    let s = applyEvent(initialState(SID), {
      id: '1',
      event: { type: 'agent.session.turn.output_text.delta', event_id: 'e1', item_id: 'm1', output_index: 0, content_index: 0, session_id: SID, turn_id: 't', delta: 'Hi' },
    })
    expect(s.items).toEqual([{ kind: 'assistant', id: 'm1', text: 'Hi', streaming: true }])
    s = applyEvent(s, { id: '2', event: { type: 'agent.session.turn.completed', event_id: 'e2', session_id: SID, turn_id: 'turn_9', turn: turn('completed') } })
    expect(s.items).toEqual([{ kind: 'assistant', id: 'm1', text: 'Hi', streaming: false }])
  })

  it('moves a tool call from running to done with its output', () => {
    const items = TWO_TURNS.items
    const call = items.findIndex((i) => i.type === 'function_call')
    const running = applyItems(initialState(SID), items.slice(0, call + 1))
    expect(running.items.at(-1)).toEqual({
      kind: 'tool', id: 'item_fn_8', callId: 'call_1', name: 'search', args: { query: 'docs' }, status: 'running',
    })
    const done = applyItems(running, items.slice(0, call + 2))
    expect(done.items.at(-1)).toEqual({
      kind: 'tool', id: 'item_fn_8', callId: 'call_1', name: 'search', args: { query: 'docs' }, status: 'done', output: '3 results',
    })
  })

  it('marks a tool failed when its output fails, and a re-sent call item does not regress it', () => {
    let s = applyEvent(initialState(SID), {
      id: '1',
      event: { type: 'agent.session.turn.item.added', event_id: 'e1', session_id: SID, turn_id: 't', item: { id: 'f1', type: 'function_call', name: 'x', call_id: 'c1', arguments: '{"a":1}', status: 'in_progress', turn_id: 't' } },
    })
    s = applyEvent(s, {
      id: '2',
      event: { type: 'agent.session.turn.item.done', event_id: 'e2', session_id: SID, turn_id: 't', item: { id: 'o1', type: 'function_call_output', call_id: 'c1', output: 'boom', error: 'boom', status: 'failed', turn_id: 't' } },
    })
    s = applyEvent(s, {
      id: '3',
      event: { type: 'agent.session.turn.item.done', event_id: 'e3', session_id: SID, turn_id: 't', item: { id: 'f1', type: 'function_call', name: 'x', call_id: 'c1', arguments: '{"a":1}', status: 'in_progress', turn_id: 't' } },
    })
    expect(s.items).toEqual([{ kind: 'tool', id: 'f1', callId: 'c1', name: 'x', args: { a: 1 }, status: 'failed', output: 'boom' }])
  })

  it('marks a call allowed without asking, even when the event comes before the call shows', () => {
    let s = applyEvent(initialState(SID), {
      event: { type: 'agent.session.approval.auto', event_id: 'a1', session_id: SID, approval_id: 'ap1', tool_name: 'x', call_id: 'c1', prompt: 'Run x', decided_by: 'always_allow' },
    })
    s = applyEvent(s, {
      id: '1',
      event: { type: 'agent.session.turn.item.added', event_id: 'e1', session_id: SID, turn_id: 't', item: { id: 'f1', type: 'function_call', name: 'x', call_id: 'c1', arguments: '{}', status: 'in_progress', turn_id: 't' } },
    })
    expect(s.items[0]).toMatchObject({ kind: 'tool', callId: 'c1', autoAllowed: 'always_allow' })
  })

  it('adds an action view on requires_action and removes it once answered', () => {
    const frames = APPROVAL.frames
    const ask = frames.findIndex((f) => f.event.type === 'agent.session.requires_action')
    const asked = fold(frames.slice(0, ask + 1))
    expect(asked.status).toBe('requires_action')
    const action = asked.items.find((v) => v.kind === 'action')
    expect(action).toMatchObject({ kind: 'action', action: { type: 'approval', id: 'appr_1', kind: 'tool_approval' } })

    const answered = fold(frames.slice(0, ask + 2))
    expect(answered.items.some((v) => v.kind === 'action')).toBe(false)
    expect(answered.status).toBe('in_progress')

    const end = applyItems(fold(frames), APPROVAL.items)
    expect(kinds(end)).toEqual(['user', 'tool', 'assistant'])
    expect(end.status).toBe('idle')
  })

  it('handles a wire function_call action from durable frames', () => {
    const fn: OAIRequiredAction = { type: 'function_call', name: 'lookup', arguments: {}, turn_id: 't', call_id: 'c9' }
    let s = applyEvent(initialState(SID), { id: '1', event: { type: 'agent.session.requires_action', event_id: 'e1', session: session('requires_action', [fn]) } })
    expect(s.items).toEqual([{ kind: 'action', id: 'action:c9', action: fn }])
    s = applyEvent(s, { id: '2', event: { type: 'agent.session.in_progress', event_id: 'e2', session: session('in_progress') } })
    expect(s.items).toEqual([])
  })

  it('keeps an approval from the status snapshot while replayed durable frames arrive', () => {
    const approval: OAIRequiredAction = { type: 'approval', id: 'appr_7', kind: 'user_question', prompt: 'Pick one', options: ['A', 'B'] }
    // The id-less snapshot (GET session) may land before the replay from Last-Event-ID 0.
    let s = applyEvent(initialState(SID), { event: { type: 'agent.session.requires_action', event_id: 'snap', session: session('requires_action', [approval]) } })
    s = applyEvent(s, { id: '1', event: { type: 'agent.session.created', event_id: 'e1', session: session('idle') } })
    s = applyEvent(s, { id: '2', event: { type: 'agent.session.in_progress', event_id: 'e2', session: session('in_progress') } })
    expect(s.items.filter((v) => v.kind === 'action')).toHaveLength(1)
    expect(s.status).toBe('requires_action')
    // A live ephemeral frame without it removes it.
    s = applyEvent(s, { event: { type: 'agent.session.in_progress', event_id: 'e', session: session('in_progress') } })
    expect(s.items).toEqual([])
    expect(s.status).toBe('in_progress')
  })

  it('ignores duplicate and replayed events', () => {
    const frames = TWO_TURNS.frames
    const once = fold(frames)
    // The same id twice.
    const twice = frames.reduce((s, f) => applyEvent(applyEvent(s, f), f), initialState(SID))
    expect(twice).toEqual(once)
    // Replayed ids up to lastEventId after a reconnect.
    const replayed = fold(frames, once)
    expect(replayed).toBe(once)
    // A replay of an older prefix with a fresh seen set (ids at or below lastEventId).
    const resumed = fold(frames.slice(0, 10), { ...once, seen: new Set() })
    expect(resumed.items).toEqual(once.items)
  })

  it('history, live events and an items refresh agree with a live-only fold plus the refresh', () => {
    const { frames, historyThrough, items } = TWO_TURNS
    const live = applyItems(fold(frames), items)
    const history = applyItems(fold(frames.slice(historyThrough), applyItems(initialState(SID), TURN1_ITEMS)), items)
    const reopened = fold(frames, applyItems(initialState(SID), items))
    expect(history.items).toEqual(live.items)
    expect(reopened.items).toEqual(live.items)
    expect(history.status).toEqual(live.status)
    expect(history.lastEventId).toEqual(live.lastEventId)
    expect(kinds(live)).toEqual(['user', 'reasoning', 'assistant', 'user', 'tool', 'assistant'])
  })

  it('applyItems keeps the images a tool returned on its card', () => {
    const image = { type: 'output_image' as const, file_id: 'timg_s_ab', filename: 'shot.png', media_type: 'image/png', bytes: 10 }
    const items: StoredSessionItem[] = [
      { id: 'f1', type: 'function_call', name: 'screenshot', call_id: 'c1', arguments: {}, status: 'in_progress', turn_id: 't' },
      { id: 'o1', type: 'function_call_output', call_id: 'c1', output: 'ok', images: [image], status: 'completed', turn_id: 't' },
    ]
    expect(applyItems(initialState(SID), items).items[0]).toMatchObject({ kind: 'tool', images: [image] })
  })

  it('applyItems maps function call outputs, skips subagent items and does not touch event ids', () => {
    const items: StoredSessionItem[] = [
      { id: 'u1', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }], status: 'completed', turn_id: 't' },
      { id: 'f1', type: 'function_call', name: 'ls', call_id: 'c1', arguments: {}, status: 'in_progress', turn_id: 't' },
      { id: 'o1', type: 'function_call_output', call_id: 'c1', output: 'a b', status: 'completed', turn_id: 't' },
      { id: 'x1', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'child' }], status: 'completed', turn_id: 't', subagent_id: 'sub_1' },
      { id: 'cmd', type: 'command_execution', command: 'ls', status: 'completed', output: 'a', turn_id: 't' },
    ]
    const s = applyItems(initialState(SID), items)
    expect(s.items).toEqual([
      { kind: 'user', id: 'u1', text: 'hi' },
      { kind: 'tool', id: 'f1', callId: 'c1', name: 'ls', args: {}, status: 'done', output: 'a b' },
      { kind: 'tool', id: 'cmd', callId: 'cmd', name: 'command', args: { command: 'ls' }, status: 'done', output: 'a' },
    ])
    expect(s.lastEventId).toBeNull()
    expect(s.seen.size).toBe(0)
  })

  it('ephemeral events do not move lastEventId or enter seen', () => {
    const s = applyEvent(initialState(SID), { id: '5', event: { type: 'agent.session.idle', event_id: 'e5', session: session('idle') } })
    const next = applyEvent(s, { event: { type: 'agent.session.in_progress', event_id: 'snap', session: session('in_progress') } })
    expect(next.lastEventId).toBe('5')
    expect(next.seen).toEqual(new Set(['5']))
    expect(next.status).toBe('in_progress')
    // The same ephemeral frame twice still applies (it carries no id to de-duplicate on).
    const again = applyEvent(next, { event: { type: 'agent.session.idle', event_id: 'snap2', session: session('idle') } })
    expect(again.status).toBe('idle')
  })

  it('adds a notice for failed, interrupted and cancelled turns, and for error events', () => {
    let s = applyEvent(initialState(SID), {
      id: '1',
      event: { type: 'agent.session.turn.failed', event_id: 'e1', session_id: SID, turn_id: 'turn_9', turn: turn('failed', { code: 'model_error', message: 'Model unavailable' }) },
    })
    s = applyEvent(s, {
      id: '2',
      event: { type: 'agent.session.turn.cancelled', event_id: 'e2', session_id: SID, turn_id: 'turn_10', turn: { ...turn('cancelled', { code: 'interrupted', message: 'Turn interrupted by a server restart' }), id: 'turn_10' } },
    })
    s = applyEvent(s, {
      id: '3',
      event: { type: 'agent.session.turn.cancelled', event_id: 'e3', session_id: SID, turn_id: 'turn_11', turn: { ...turn('cancelled'), id: 'turn_11' } },
    })
    s = applyEvent(s, { event: { type: 'error', event_id: 'err1', session_id: SID, error: { message: 'dispatch failed' } } })
    expect(s.items).toEqual<MessageView[]>([
      { kind: 'notice', id: 'notice:turn_9', level: 'failed', message: 'Model unavailable' },
      { kind: 'notice', id: 'notice:turn_10', level: 'interrupted', message: 'Turn interrupted by a server restart' },
      { kind: 'notice', id: 'notice:turn_11', level: 'cancelled', message: 'Stopped' },
      { kind: 'notice', id: 'notice:err1', level: 'failed', message: 'dispatch failed' },
    ])
  })

  it('a streamed subagent turn (not sent by the current backend) updates its card', () => {
    const child = { ...turn('in_progress'), id: 'turn_c', subagent_id: 'researcher' }
    let s = applyEvent(initialState(SID), { id: '1', event: { type: 'agent.session.turn.created', event_id: 'e1', session_id: SID, turn: child } })
    const card = { kind: 'subagent', id: 'subagent:researcher', sessionId: SID, subagentId: 'researcher', name: 'Subagent', startedAt: 1 }
    expect(s.items).toEqual([{ ...card, status: 'in_progress', endedAt: undefined }])
    s = applyEvent(s, { id: '2', event: { type: 'agent.session.turn.completed', event_id: 'e2', session_id: SID, turn_id: 'turn_c', turn: { ...child, status: 'completed', completed_at: 5 } } })
    expect(s.items).toEqual([{ ...card, status: 'completed', endedAt: 5 }])
  })

  it('an optimistic user message is replaced by the server item with the same text', () => {
    let s = appendLocalUserMessage(initialState(SID), 'Say hello')
    expect(s.items).toEqual([{ kind: 'user', id: 'local:1', text: 'Say hello' }])
    s = applyItems(fold(TWO_TURNS.frames.slice(0, 6), s), TWO_TURNS.items.slice(0, 1))
    expect(s.items.filter((v) => v.kind === 'user')).toEqual([{ kind: 'user', id: 'item_msg_3', text: 'Say hello' }])
  })

  it('keeps pending actions after the conversation even when they arrive first', () => {
    const approval: OAIRequiredAction = { type: 'approval', id: 'appr_7', kind: 'tool_approval', prompt: 'Approve', options: ['approve', 'deny'] }
    let s = applyEvent(initialState(SID), { event: { type: 'agent.session.requires_action', event_id: 'snap', session: session('requires_action', [approval]) } })
    s = applyItems(fold(TWO_TURNS.frames.slice(0, 4), s), TWO_TURNS.items.slice(0, 1))
    expect(kinds(s)).toEqual(['user', 'action'])
  })

  it('replaying a message the items already show never doubles its text, even mid-replay', () => {
    const { frames, historyThrough } = TWO_TURNS
    const loaded = applyItems(initialState(SID), TURN1_ITEMS)
    const lastDelta = frames.slice(0, historyThrough).findLastIndex((f) => f.event.type === 'agent.session.turn.output_text.delta')
    const mid = fold(frames.slice(0, lastDelta + 1), loaded)
    expect(mid.items).toEqual(loaded.items)
    expect(fold(frames.slice(0, historyThrough), loaded).items).toEqual(loaded.items)
  })

  it('a replayed notice for an older turn lands inside that turn', () => {
    const items: StoredSessionItem[] = [
      { id: 'u1', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'one' }], status: 'completed', turn_id: 'turn_a' },
      { id: 'a1', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'reply' }], status: 'completed', turn_id: 'turn_a' },
      { id: 'u2', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'two' }], status: 'completed', turn_id: 'turn_b' },
    ]
    let s = applyItems(initialState(SID), items)
    s = applyEvent(s, { id: '1', event: { type: 'agent.session.turn.cancelled', event_id: 'e1', session_id: SID, turn_id: 'turn_a', turn: { ...turn('cancelled'), id: 'turn_a' } } })
    s = applyEvent(s, { id: '2', event: { type: 'agent.session.turn.failed', event_id: 'e2', session_id: SID, turn_id: 'turn_b', turn: { ...turn('failed', { code: 'x', message: 'boom' }), id: 'turn_b' } } })
    expect(s.items.map((v) => v.id)).toEqual(['u1', 'a1', 'notice:turn_a', 'u2', 'notice:turn_b'])
  })

  it('a failed turn whose user message arrives after the notice (sent from elsewhere) keeps the notice last', () => {
    // Live: a message posted from another tab fails at once; the stream's turn.failed comes before the items refresh.
    const items: StoredSessionItem[] = [
      { id: 'u1', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'one' }], status: 'completed', turn_id: 'turn_a' },
      { id: 'a1', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'reply' }], status: 'completed', turn_id: 'turn_a' },
    ]
    let s = applyItems(initialState(SID), items)
    s = applyEvent(s, { id: '1', event: { type: 'agent.session.turn.failed', event_id: 'e1', session_id: SID, turn_id: 'turn_b', turn: { ...turn('failed', { code: 'x', message: 'bad model' }), id: 'turn_b' } } })
    s = applyItems(s, [
      ...items,
      { id: 'u2', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'two' }], status: 'completed', turn_id: 'turn_b' },
    ])
    expect(s.items.map((v) => v.id)).toEqual(['u1', 'a1', 'u2', 'notice:turn_b'])
  })

  it('a reply after a steering message follows it', () => {
    let s = applyItems(fold(TWO_TURNS.frames.slice(0, 4)), TWO_TURNS.items.slice(0, 1)) // turn_2 open, its user message shown
    s = appendLocalUserMessage(s, 'actually, be brief')
    s = fold(TWO_TURNS.frames.slice(4, TWO_TURNS.historyThrough), s)
    expect(s.items.map((v) => v.id)).toEqual(['item_msg_3', 'local:1', 'item_msg_4'])
    s = applyItems(s, TURN1_ITEMS)
    expect(s.items.map((v) => v.id)).toEqual(['item_msg_3', 'local:1', 'item_reason_4', 'item_msg_4'])
  })

  it('does not mutate the previous state', () => {
    const s = initialState(SID)
    const before = applyItems(s, [])
    const snapshot = structuredClone(before)
    fold(TWO_TURNS.frames, before)
    expect(before).toEqual(snapshot)
  })
})

describe('message text', () => {
  it('is kept as saved, even when it starts like its step\'s reasoning (the backend no longer repeats it)', () => {
    const items = [
      { id: 'item_reason_5', type: 'reasoning', summary: [{ type: 'summary_text', text: 'Ok' }], status: 'completed', turn_id: 'turn_1' },
      { id: 'item_msg_5', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Okay, the answer is 4.' }], status: 'completed', turn_id: 'turn_1' },
    ] as StoredSessionItem[]
    const s = applyItems(initialState(SID), items)
    expect(s.items.find((v) => v.id === 'item_msg_5')).toMatchObject({ kind: 'assistant', text: 'Okay, the answer is 4.' })
  })
})

describe('event ids', () => {
  it('compares <n> and <n>.<sub> ids as pairs, not decimals', () => {
    expect(isAtOrBefore('12.1', '12')).toBe(false)
    expect(isAtOrBefore('12', '12.1')).toBe(true)
    expect(isAtOrBefore('12.9', '12.10')).toBe(true)
    expect(isAtOrBefore('12.10', '12.9')).toBe(false)
    expect(isAtOrBefore('13', '12.10')).toBe(false)
    expect(isAtOrBefore('4', null)).toBe(false)
  })

  it('ignores a replayed item frame at or before the last id', () => {
    const user = { id: 'item_msg_3', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }], status: 'completed', turn_id: 'turn_2' } as StoredSessionItem
    const frame = { type: 'agent.session.turn.item.done', event_id: 'e', session_id: SID, turn_id: 'turn_2', item: user } as OAISessionEvent
    let s = applyEvent(initialState(SID), { id: '4.1', event: frame })
    s = applyEvent(s, { id: '5', event: { ...frame, item: { ...user, id: 'item_msg_5' } } as OAISessionEvent })
    const again = applyEvent(s, { id: '4.2', event: { ...frame, item: { ...user, id: 'item_msg_9' } } as OAISessionEvent })
    expect(again).toBe(s)
  })
})

describe('streamed items (the full item log on the stream)', () => {
  const user = { id: 'item_msg_3', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Search' }], status: 'completed', turn_id: 'turn_2' } as StoredSessionItem
  const reasoning = { id: 'item_reason_4', type: 'reasoning', summary: [{ type: 'summary_text', text: 'Look it up.' }], status: 'completed', turn_id: 'turn_2' } as StoredSessionItem
  const call = { id: 'item_fn_5', type: 'function_call', call_id: 'c1', name: 'search', arguments: '{"q":"x"}', status: 'in_progress', turn_id: 'turn_2' } as StoredSessionItem
  const output = { id: 'item_out_6', type: 'function_call_output', call_id: 'c1', output: '3 results', status: 'completed', turn_id: 'turn_2' } as StoredSessionItem
  const ev = (type: 'agent.session.turn.item.added' | 'agent.session.turn.item.done', item: StoredSessionItem) =>
    ({ type, event_id: `e_${item.id}`, session_id: SID, turn_id: 'turn_2', item }) as OAISessionEvent

  it('shows user messages, reasoning, tool calls and outputs live, and keeps the log for the trajectory', () => {
    const s = fold([
      { id: '2.1', event: ev('agent.session.turn.item.done', user) },
      { id: '2.2', event: ev('agent.session.turn.item.done', reasoning) },
      { id: '2.3', event: ev('agent.session.turn.item.added', call) },
      { id: '2.4', event: ev('agent.session.turn.item.done', output) },
    ])
    expect(s.items).toEqual([
      { kind: 'user', id: 'item_msg_3', text: 'Search' },
      { kind: 'reasoning', id: 'item_reason_4', text: 'Look it up.', streaming: false },
      { kind: 'tool', id: 'item_fn_5', callId: 'c1', name: 'search', args: { q: 'x' }, status: 'done', output: '3 results' },
    ])
    expect(s.log.map((i) => i.id)).toEqual(['item_msg_3', 'item_reason_4', 'item_fn_5', 'item_out_6'])
    expect(s.lastEventId).toBe('2.4')
  })

  it('upserts a streamed item the loaded log already has, in place', () => {
    const loaded = applyItems(initialState(SID), [user, call])
    const s = applyEvent(loaded, { id: '2.3', event: ev('agent.session.turn.item.added', call) })
    expect(s.log).toEqual([user, call])
  })
})

describe('live subagent events', () => {
  const subagent = { id: 'child_1', object: 'agent.session.subagent', session_id: 'child_1', parent_session_id: SID, status: 'active', created_at: 10 } as const
  const childTurn = (status: OAITurn['status']) => ({ id: 'turn_c1', object: 'agent.session.turn', session_id: 'child_1', agent_id: 'a', status, created_at: 11, error: null, ...(status === 'completed' ? { completed_at: 20 } : {}) }) as OAITurn
  const childItem = { id: 'item_msg_7', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'done' }], status: 'completed', turn_id: 'turn_c1' } as StoredSessionItem

  it('makes a card, tracks its turn and items, and keeps child items out of the chat', () => {
    let s = applyEvent(initialState(SID), { event: { type: 'agent.session.subagent.created', event_id: 'x1', session_id: SID, subagent } })
    expect(s.items.find((v) => v.kind === 'subagent')).toMatchObject({ subagentId: 'child_1', status: 'queued' })
    s = applyEvent(s, { event: { type: 'agent.session.subagent.updated', event_id: 'x2', session_id: SID, subagent, turn: childTurn('in_progress') } })
    expect(s.items.find((v) => v.kind === 'subagent')).toMatchObject({ status: 'in_progress' })
    s = applyEvent(s, { event: { type: 'agent.session.subagent.item.done', event_id: 'x3', session_id: SID, subagent_id: 'child_1', turn_id: 'turn_c1', item: childItem } })
    s = applyEvent(s, { event: { type: 'agent.session.subagent.updated', event_id: 'x4', session_id: SID, subagent, turn: childTurn('completed') } })
    s = applyEvent(s, { event: { type: 'agent.session.subagent.closed', event_id: 'x5', session_id: SID, subagent: { ...subagent, status: 'closed', closed_at: 21 } } })
    expect(s.items.filter((v) => v.kind === 'subagent')).toEqual([expect.objectContaining({ status: 'completed', endedAt: 20 })])
    expect(s.items.some((v) => v.id === 'item_msg_7')).toBe(false)
    expect(s.subagents).toEqual([{ subagent: { ...subagent, status: 'closed', closed_at: 21 }, turns: [childTurn('completed')], items: [{ ...childItem, subagent_id: 'child_1' }] }])
    expect(s.log).toEqual([])
    // Ephemeral: no id moves.
    expect(s.lastEventId).toBeNull()
  })

  it('names a delegated saved agent by its agent argument, without the qualifier, and shows its task', () => {
    const call = { id: 'f9', type: 'function_call', name: 'delegate_to_agent', call_id: 'c9', arguments: '{"agent":"Echo helper (Yours)","task":"Echo PONG"}', status: 'completed', turn_id: 't' } as StoredSessionItem
    const out = { id: 'o9', type: 'function_call_output', call_id: 'c9', output: '{"started":true,"subagent_id":"child_1"}', status: 'completed', turn_id: 't' } as StoredSessionItem
    let s = applyItems(initialState(SID), [call, out])
    s = applyEvent(s, { event: { type: 'agent.session.subagent.created', event_id: 'x1', session_id: SID, subagent } })
    expect(s.items.find((v) => v.kind === 'subagent')).toMatchObject({ name: 'Echo helper', prompt: 'Echo PONG' })
  })

  it('drops an item for a child it does not know yet (the next /subagents read has it)', () => {
    const s0 = initialState(SID)
    const s = applyEvent(s0, { event: { type: 'agent.session.subagent.item.done', event_id: 'x', session_id: SID, subagent_id: 'nope', turn_id: 't', item: childItem } })
    expect(s.subagents).toEqual([])
  })
})

describe('slash command results', () => {
  const item = { id: 'item_cmd_7', type: 'slash_command', command_id: 'c1', name: 'compact', status: 'completed', text: 'Compacted', turn_id: null } as const

  it('shows a turn-less item from the stream as a command view', () => {
    const s = applyEvent(initialState(SID), { id: '5', event: { type: 'agent.session.item.done', event_id: 'e5', session_id: SID, turn_id: null, item } })
    expect(s.items).toEqual([{ kind: 'command', id: 'item_cmd_7', name: 'compact', ok: true, text: 'Compacted' }])
  })

  it('does not double an item that arrives from both the response and the log', () => {
    const event = { type: 'agent.session.item.done', event_id: 'x', session_id: SID, turn_id: null, item } as const
    let s = applyEvent(initialState(SID), { event })
    s = applyItems(s, [item])
    expect(s.items.filter((v) => v.kind === 'command')).toHaveLength(1)
  })

  it('marks a failed command and keeps its arguments', () => {
    const s = applyItems(initialState(SID), [{ ...item, name: 'feedback', args: 'x', status: 'failed', text: 'Usage' }])
    expect(s.items).toEqual([{ kind: 'command', id: 'item_cmd_7', name: 'feedback', args: 'x', ok: false, text: 'Usage' }])
  })

  it('places a turn-less item after the items logged before it', () => {
    const s = applyItems(initialState(SID), [...TURN1_ITEMS, item])
    expect(s.items.at(-1)).toMatchObject({ kind: 'command' })
  })
})
