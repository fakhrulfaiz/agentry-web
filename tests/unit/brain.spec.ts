import { describe, expect, it } from 'vitest'
import { brainSections, brainValue, parseBrainValue } from '@/coding/brain'
import type { Harness } from '@/coding/tools'

const harness = (over: Partial<Harness>): Harness => ({ id: 'coding:codex', name: 'Codex', kind: 'coding', available: true, where: ['desktop'], ...over })

describe('brain', () => {
  it('round-trips a tool with and without a model', () => {
    expect(parseBrainValue(brainValue({ tool: 'opencode', model: 'opencode/big-pickle' }))).toEqual({ tool: 'opencode', model: 'opencode/big-pickle' })
    expect(parseBrainValue(brainValue({ tool: 'custom:ab12' }))).toEqual({ tool: 'custom:ab12' })
    expect(parseBrainValue('gpt-5')).toBeUndefined()
  })
  it('lists a tool default and the models, keeps a saved unknown model, greys a tool that is not ready', () => {
    const [ready, down] = brainSections([harness({ models: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', blocked: true }] }), harness({ id: 'coding:gemini', name: 'Gemini CLI', available: false, reason: 'Not installed' })], { tool: 'codex', model: 'old' })
    expect(ready!.options.map((option) => option.label)).toEqual(['Codex default', 'old', 'A'])
    expect(down!.options[0]).toMatchObject({ isDisabled: true, description: 'Not installed' })
  })
})
