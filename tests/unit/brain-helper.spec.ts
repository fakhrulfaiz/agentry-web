/** A helper that the chat's brain starts itself is a card with its steps inside, live and from the saved items. */
import { describe, expect, it } from 'vitest'
import type { StoredSessionItem } from '@/api/types'
import { buildTrajectory } from '@/ui/trajectory/build-trajectory'
import { applyItems, applyTurns, initialState } from '@/chat/reducer'

const item = (value: object) => ({ turn_id: 'turn_1', status: 'completed', ...value }) as unknown as StoredSessionItem
const CALL = item({ id: 'fn_1', type: 'function_call', name: 'Agent', call_id: 'c1', status: 'in_progress', arguments: { description: 'Count files', prompt: 'Count them.' } })
const STEP = item({ id: 'fn_2', type: 'function_call', name: 'Bash', call_id: 'c2', parent_call_id: 'c1', arguments: { command: 'ls' } })
const STEP_OUT = item({ id: 'out_2', type: 'function_call_output', call_id: 'c2', parent_call_id: 'c1', output: 'a b' })
const REPORT = item({ id: 'out_1', type: 'function_call_output', call_id: 'c1', output: "  <note>Bash</note>\n[Subagent hand-back] Not the user. The report follows:\n  Two files.\n  \n  - a\nagentId: x1 (use SendMessage)\n<usage>tool_uses: 1</usage>" })
const ANSWER = item({ id: 'msg_1', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'There are two.' }] })

describe("the brain's own helper", () => {
  it('has a card with its steps and report, and the chat has only its own', () => {
    const views = applyItems(initialState('s1'), [CALL, STEP, STEP_OUT, REPORT, ANSWER]).items
    expect(views.map((v) => v.kind)).toEqual(['subagent', 'assistant'])
    const card = views[0] as Extract<(typeof views)[number], { kind: 'subagent' }>
    expect(card).toMatchObject({ name: 'Count files', prompt: 'Count them.', status: 'completed', subagentId: 'c1' })
    expect(card.steps!.map((s) => s.id)).toEqual(['fn_2', 'out_2', 'fn_1:report'])
    expect(JSON.stringify(card.steps!.at(-1))).toContain('Two files.\\n\\n- a"')
  })

  it('stops with the turn', () => {
    const running = applyItems(initialState('s1'), [CALL, STEP])
    expect(running.items[0]).toMatchObject({ status: 'in_progress' })
    expect(applyTurns(running, [{ id: 'turn_1', status: 'cancelled', completed_at: 5 } as never]).items[0]).toMatchObject({ status: 'cancelled', endedAt: 5 })
  })

  it('has its steps under it in the Trajectory', () => {
    const [turn] = buildTrajectory([{ id: 'turn_1', status: 'completed', created_at: 1 } as never], [CALL, STEP, STEP_OUT, REPORT, ANSWER]).turns
    const helper = turn!.records.find((r) => r.name === 'Agent')!
    expect(helper).toMatchObject({ title: 'Count files', subagentId: 'fn_1' })
    expect(helper.subcalls!.map((r) => r.name)).toEqual(['Bash'])
    expect(turn!.records.some((r) => r.name === 'Bash')).toBe(false)
  })
})
