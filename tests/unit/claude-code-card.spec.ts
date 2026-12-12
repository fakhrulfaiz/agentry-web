import { describe, expect, it } from 'vitest'
import type { OAISubagent, OAITurn, StoredSessionItem } from '@/api/types'
import { applyItems, applySubagents, initialState } from '@/chat/reducer'

describe('Claude Code helper card', () => {
  it('is named by the helper resource, not by the call description, and ends when its turn does', () => {
    const items = [
      { id: 'item_fn_1', type: 'function_call', name: 'subagent_claude_code', call_id: 'c1', arguments: { description: 'Make a file', prompt: 'create HELLO2.md' }, status: 'in_progress', turn_id: 'turn_1' },
      { id: 'item_fn_out_2', type: 'function_call_output', call_id: 'c1', output: 'started subagent run-9', status: 'completed', turn_id: 'turn_1' },
    ] as unknown as StoredSessionItem[]
    const subagent: OAISubagent = { id: 'run-9', object: 'agent.session.subagent', session_id: 'run-9', parent_session_id: 's1', status: 'closed', created_at: 100, closed_at: 110, model: null, name: 'Claude Code', provider: 'claude-code' }
    const turn = { id: 'turn_run-9', object: 'agent.session.turn', session_id: 'run-9', agent_id: 'a', status: 'completed', created_at: 100, started_at: 100, completed_at: 110, subagent_id: 'run-9', error: null, usage: null } as OAITurn
    const state = applySubagents(applyItems(initialState('s1'), items), [{ subagent, turns: [turn] }])
    expect(state.items.find((v) => v.kind === 'subagent')).toMatchObject({ name: 'Claude Code', prompt: 'create HELLO2.md', status: 'completed', startedAt: 100, endedAt: 110 })
  })
})
