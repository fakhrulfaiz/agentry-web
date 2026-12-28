import { describe, expect, it } from 'vitest'
import type { OAISessionEvent, OAITurn, StoredSessionItem } from '@/api/types'
import { applyEvent, applyItems, applySubagents, applyTurns, initialState } from '@/chat/reducer'

const message = (n: number, role: 'user' | 'assistant', turn: string, text: string): StoredSessionItem =>
  ({ id: `item_msg_${n}`, type: 'message', role, turn_id: turn, status: 'completed', content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }] })
const turn = (id: string): OAITurn => ({ id, object: 'agent.session.turn', session_id: 's', agent_id: 'a', status: 'completed', created_at: 100, started_at: 100, completed_at: 101 })

const ITEMS = [message(1, 'user', 'turn_1', 'one'), message(2, 'assistant', 'turn_1', 'first'), message(3, 'user', 'turn_2', 'two'), message(4, 'assistant', 'turn_2', 'second')]
const ids = (list: ReadonlyArray<{ id: string }>) => list.map((one) => one.id)
const rewound = (from: number, turnIds: string[]) =>
  ({ type: 'agent.session.rewound', event_id: 'evt_s_9', session_id: 's', item_id: `item_msg_${from}`, item_ids: ITEMS.slice(from - 1).map((i) => i.id), turn_ids: turnIds }) as OAISessionEvent
const loaded = () => applyItems(applyTurns(initialState('s'), [turn('turn_1'), turn('turn_2')]), ITEMS)
const after = (s: ReturnType<typeof initialState>, event: OAISessionEvent) => applyEvent(s, { event })

describe('a rewind in the chat state', () => {
  it('takes the messages and their turn out of every list, and keeps them for the folded line', () => {
    const s = after(loaded(), rewound(3, ['turn_2']))
    expect(ids(s.items)).toEqual(['item_msg_1', 'item_msg_2'])
    expect(ids(s.log)).toEqual(['item_msg_1', 'item_msg_2'])
    expect(ids(s.turns)).toEqual(['turn_1'])
    expect(s.taken.map((group) => [group.after, ids(group.items)])).toEqual([['item_msg_2', ['item_msg_3', 'item_msg_4']]])
  })

  it('is not undone by replayed frames or an older read', () => {
    let s = after(loaded(), rewound(3, ['turn_2']))
    s = after(s, { type: 'agent.session.turn.output_text.delta', event_id: 'evt_s_5', session_id: 's', turn_id: 'turn_2', item_id: 'item_msg_4', delta: 'second', offset: 0 } as unknown as OAISessionEvent)
    s = after(s, { type: 'agent.session.item.done', event_id: 'evt_s_6', session_id: 's', turn_id: 'turn_2', item: ITEMS[3] } as unknown as OAISessionEvent)
    expect(ids(s.items)).toEqual(['item_msg_1', 'item_msg_2'])
    expect(ids(s.log)).toEqual(['item_msg_1', 'item_msg_2'])
  })

  it('folds an earlier stretch and a later one into one, also as loaded from the start', () => {
    const twice = after(after(loaded(), rewound(3, ['turn_2'])), rewound(1, ['turn_1']))
    const fresh = applyItems(initialState('s'), ITEMS.map((item) => ({ ...item, taken_back: true as const })))
    for (const s of [twice, fresh]) {
      expect(s.items).toEqual([])
      expect(s.taken.map((group) => [group.after, ids(group.items)])).toEqual([[null, ids(ITEMS)]])
    }
  })

  it('drops the helper a taken-back answer started', () => {
    const call: StoredSessionItem = { id: 'item_out_1', type: 'function_call_output', call_id: 'c1', output: 'started subagent sub_1', status: 'completed', turn_id: 'turn_2' }
    const helper = { turns: [], items: [], subagent: { id: 'sub_1', object: 'agent.session.subagent', session_id: 's', parent_session_id: 's', status: 'closed', created_at: 100, name: 'Helper' } }
    const s = applySubagents(applyItems(initialState('s'), [...ITEMS.slice(0, 3), { ...call, taken_back: true }]), [helper] as never)
    expect(s.subagents).toEqual([])
    expect(s.items.some((v) => v.kind === 'subagent')).toBe(false)
  })
})
