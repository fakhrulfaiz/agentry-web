import { describe, expect, it } from 'vitest'
import type { OAISubagent, OAITurn, StoredSessionItem } from '@/api/types'
import { isDelegation, relayedBot } from '@/chat/delegation'
import { applyItems, applySubagents, mergeSubagents, applyTurns, initialState, type MessageView } from '@/chat/reducer'
import { deriveTasks } from '@/chat/tasks'
import { initialRoomState, roomReducer, selectLines } from '@/ui/bots/room-reducer'

type Card = Extract<MessageView, { kind: 'subagent' }>
const cards = (items: MessageView[]) => items.filter((v): v is Card => v.kind === 'subagent')

function call(id: string, name: string, args: unknown, output: string, turn = 't1'): StoredSessionItem[] {
  return [
    { id: `fc_${id}`, type: 'function_call', name, call_id: id, arguments: JSON.stringify(args), status: 'completed', turn_id: turn },
    { id: `fo_${id}`, type: 'function_call_output', call_id: id, output, status: 'completed', turn_id: turn },
  ] as unknown as StoredSessionItem[]
}
const child = (id: string, over: Partial<OAISubagent> = {}): OAISubagent => ({ id, object: 'agent.session.subagent', session_id: id, parent_session_id: 's1', status: 'closed', created_at: 100, closed_at: 120, model: null, ...over })
const turn = (id: string, created_at: number): OAITurn => ({ id, object: 'agent.session.turn', session_id: 's1', agent_id: 'a', status: 'completed', created_at, started_at: created_at, completed_at: created_at + 1, error: null, usage: null }) as OAITurn
const message = (id: string, role: 'user' | 'assistant', text: string, turn_id: string) => ({ id, type: 'message', role, content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }], status: 'completed', turn_id }) as unknown as StoredSessionItem

describe('a read of the subagents that comes back late', () => {
  it('keeps a subagent and a step that began while it was on its way', () => {
    const step = (id: string, status: string) => ({ id, type: 'function_call', name: 'read', arguments: '{}', status, call_id: id }) as unknown as StoredSessionItem
    const live = applySubagents(initialState('s1'), [
      { subagent: child('k1'), turns: [turn('t1', 100)], items: [step('a', 'completed'), step('b', 'in_progress')] },
      { subagent: child('k2', { status: 'active' }), turns: [], items: [step('c', 'in_progress')] },
    ])
    const after = mergeSubagents(live, [{ subagent: child('k1', { status: 'active' }), turns: [], items: [step('a', 'in_progress')] }])
    expect(after.subagents.map((run) => [run.subagent.id, run.subagent.status, run.turns.length, run.items?.map((item) => `${item.id} ${(item as { status?: string }).status}`)])).toEqual([
      ['k1', 'closed', 1, ['a completed', 'b in_progress']], ['k2', 'active', 0, ['c in_progress']],
    ])
  })
})

describe('delegate cards', () => {
  it('names the card from delegate arguments', () => {
    const items = call('c1', 'delegate', { to: 'Reviewer (Yours)', task: 'Review the diff\nmore' }, '{"started":true,"id":"k1"}')
    const state = applySubagents(applyItems(initialState('s1'), items), [{ subagent: child('k1'), turns: [] }])
    expect(cards(state.items)[0]).toMatchObject({ name: 'Reviewer', prompt: 'Review the diff\nmore', titled: true })
  })

  it('still renders a chat that used the old delegation tools', () => {
    const items = [
      ...call('a', 'subagent', { description: 'Search docs', prompt: 'find x' }, 'started subagent k1'),
      ...call('b', 'delegate_to_agent', { agent: 'Echo helper (Yours)', task: 'say hi' }, 'started subagent k2'),
    ]
    const state = applySubagents(applyItems(initialState('s1'), items), [{ subagent: child('k1'), turns: [] }, { subagent: child('k2'), turns: [] }])
    expect(cards(state.items).map((c) => [c.name, c.prompt, c.titled])).toEqual([['Search docs', 'find x', undefined], ['Echo helper', 'say hi', undefined]])
    for (const name of ['delegate', 'subagent', 'subagent_fork', 'delegate_to_agent', 'delegate_to_bot', 'subagent_claude_code']) expect(isDelegation(name)).toBe(true)
    expect(isDelegation('read')).toBe(false)
  })

  it('shows a bot relay note for delegate to @wren and for delegate_to_bot', () => {
    expect(relayedBot('delegate', { to: '@wren', task: 'x' })).toBe('wren')
    expect(relayedBot('delegate_to_bot', { bot: '@wren' })).toBe('wren')
    expect(relayedBot('delegate', { to: 'helper' })).toBeNull()
    const views = (name: string, args: unknown): MessageView[] => [{ kind: 'tool', id: 'i', callId: 'c', name, args, status: 'running' }]
    for (const [name, args] of [['delegate', { to: '@wren', task: 'x' }], ['delegate_to_bot', { bot: 'wren' }]] as const) {
      const state = roomReducer({ ...initialRoomState(), room: { id: 'r' } as never }, { type: 'live', sessionId: 's', botId: 'b', views: views(name, args) })
      expect(selectLines(state).map((l) => l.text)).toEqual(['@wren is working…'])
    }
  })

  it('a failed or interrupted run shows its status, and Stop has nothing to stop', () => {
    const run = child('k1', { provider: 'claude-code', name: 'Claude Code', task: 'fix it', run_status: 'interrupted', failure: 'other' })
    const state = applySubagents(initialState('s1'), [{ subagent: run, turns: [] }])
    expect(cards(state.items)[0]).toMatchObject({ status: 'failed', runStatus: 'interrupted', prompt: 'fix it' })
    const live = applySubagents(initialState('s1'), [{ subagent: child('k2', { provider: 'codex', name: 'Codex', status: 'active', run_status: 'running', task: 't' }), turns: [] }])
    expect(cards(live.items)[0]).toMatchObject({ status: 'in_progress' })
  })

  it('puts the task first line on the Tasks rows of coding runs', () => {
    const runs = [1, 2, 3].map((n) => ({ subagent: child(`k${String(n)}`, { provider: 'claude-code', name: 'Claude Code', task: `Task ${String(n)}\nmore`, run_status: 'completed' as const }), turns: [] }))
    const state = applySubagents(initialState('s1'), runs)
    expect(deriveTasks(state.items, runs, new Map()).map((r) => [r.name, r.title])).toEqual([['Claude Code', 'Task 1'], ['Claude Code', 'Task 2'], ['Claude Code', 'Task 3']])
  })
})

describe('a run sent straight to a coding tool', () => {
  const log = [message('u1', 'user', 'first', 't1'), message('a1', 'assistant', 'one', 't1'), message('u2', 'user', 'second', 't2'), message('a2', 'assistant', 'two', 't2')]
  const turns = [turn('t1', 50), turn('t2', 200)]
  const direct = child('k9', { provider: 'claude-code', name: 'Claude Code', task: 'fix the login', direct: true, run_status: 'completed', created_at: 100, closed_at: 120 })
  const order = (items: MessageView[]) => items.map((v) => (v.kind === 'user' || v.kind === 'assistant' ? v.text : v.kind === 'subagent' ? `card:${v.subagentId}` : v.kind))

  it('shows the user message right before its card, in order by time, live and after a reload, once', () => {
    // Read order of a reload: items, turns, then subagents; and the other way round.
    const a = applySubagents(applyTurns(applyItems(initialState('s1'), log), turns), [{ subagent: direct, turns: [] }])
    const b = applyTurns(applyItems(applySubagents(initialState('s1'), [{ subagent: direct, turns: [] }]), log), turns)
    const expected = ['first', 'one', '@Claude Code fix the login', 'card:k9', 'second', 'two']
    expect(order(a.items)).toEqual(expected)
    expect(order(b.items)).toEqual(expected)
    // The same read again (a poll, a reconnect) adds nothing.
    const again = applySubagents(a, [{ subagent: direct, turns: [] }])
    expect(order(again.items)).toEqual(expected)
  })

  it('keeps several runs sent one after the other in order, each message with its card', () => {
    const run = (id: string, created_at: number, over: Partial<OAISubagent> = {}) => ({ subagent: { ...direct, id, created_at, task: id, ...over }, turns: [] })
    // The oldest was stored before the API said `direct`: a card with no message, still first.
    const children = [run('r1', 10, { direct: false }), run('r2', 20), run('r3', 30)]
    const expected = ['card:r1', '@Claude Code r2', 'card:r2', '@Claude Code r3', 'card:r3']
    expect(order(applySubagents(initialState('s1'), children).items)).toEqual(expected)
    // The newest arrives live, after the others.
    expect(order(applySubagents(applySubagents(initialState('s1'), children.slice(0, 2)), children).items)).toEqual(expected)
  })

  it('shows no message for a run the model started', () => {
    const state = applySubagents(applyItems(initialState('s1'), log), [{ subagent: { ...direct, direct: false }, turns: [] }])
    expect(order(state.items).filter((x) => x.startsWith('@'))).toEqual([])
  })
})
