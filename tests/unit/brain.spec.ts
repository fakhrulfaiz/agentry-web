import { describe, expect, it } from 'vitest'
import { brainFields, brainLabel, brainOf, brainSections, brainValue, modelName, parseBrainValue } from '@/coding/brain'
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
    expect(down!.options[0]).toMatchObject({ disabled: true, description: 'Not installed' })
  })

  const echo = harness({ id: 'dock/echo', name: 'Echo', kind: 'agent', models: [{ id: 'fast', label: 'Fast' }] })
  it('groups your agents outside Agentry, and has no group without any', () => {
    expect(brainSections([harness({})], null).map((section) => section.title)).toEqual(['Codex'])
    const down = harness({ id: 'dock/crew', name: 'Crew', kind: 'agent', available: false, reason: 'Crew needs a key' })
    const [, yours] = brainSections([harness({}), echo, down], { runs_on: 'dock/crew', model: 'big' })
    expect(yours).toMatchObject({ title: 'Your agents', options: [{ value: 'runs-on:dock/echo', label: 'Echo' }, { label: 'Echo · Fast' }, { value: 'runs-on:dock/crew|big', disabled: true, description: 'Crew needs a key' }] })
    expect(parseBrainValue(yours!.options[1]!.value)).toEqual({ runs_on: 'dock/echo', model: 'fast' })
    // The agent is gone: the choice still has a name in the picker.
    expect(brainSections([], { runs_on: 'dock/echo' })[0]!.options).toEqual([{ value: 'runs-on:dock/echo', label: 'echo', description: 'Not available', disabled: true }])
  })
  it('names one in words, also from a usage row', () => {
    expect(brainLabel({ runs_on: 'dock/echo', model: 'fast' }, [echo])).toBe('Echo · Fast')
    expect(modelName('dock/echo@fast', [echo])).toBe('Echo · Fast')
    expect(modelName('dock/echo', [echo])).toBe('Echo')
    expect(modelName('dock/echo2', [echo])).toBe('dock/echo2')
  })
  it('clears the other kind in the same update', () => {
    const outside = { runs_on: 'dock/echo', model: null }
    expect(brainFields(outside, { brain: { tool: 'codex' } })).toEqual({ brain: 'default', runs_on: 'dock/echo', model: null })
    expect(brainFields({ tool: 'codex' }, { runs_on: 'dock/echo', model: 'fast' })).toEqual({ runs_on: 'default', brain: { tool: 'codex' } })
    expect(brainFields(null, { runs_on: 'dock/echo' })).toEqual({ runs_on: null })
    expect(brainFields(null, {}, outside)).toEqual({ runs_on: null })
    expect(brainFields(null, { brain: { tool: 'codex' } }, outside)).toEqual({ brain: null })
    expect(brainFields('default', { runs_on: 'dock/echo' })).toEqual({ runs_on: 'default' })
    expect(brainFields('default', {})).toEqual({})
    expect(brainOf({ runs_on: null, model: 'm' })).toBeNull()
    expect(brainOf({ model: 'm' })).toBeUndefined()
  })
})
