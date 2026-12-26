import { describe, expect, it } from 'vitest'
import { brainFields, brainLabel, brainOf, brainRows, brainValue, modelName, modelRows, parseBrainValue } from '@/coding/brain'
import type { Harness } from '@/coding/tools'

const harness = (over: Partial<Harness>): Harness => ({ id: 'coding:codex', name: 'Codex', kind: 'coding', available: true, where: ['desktop'], ...over })

describe('brain', () => {
  it('names a brain in the picker without its model', () => {
    expect(parseBrainValue(brainValue({ tool: 'custom:ab12', model: 'x' }))).toEqual({ tool: 'custom:ab12' })
    expect(parseBrainValue(brainValue({ runs_on: 'dock/echo', model: 'fast' }))).toEqual({ runs_on: 'dock/echo' })
    expect(parseBrainValue('agentry')).toBeUndefined()
  })
  it('lists the default by name and the models, and keeps a saved one that is gone', () => {
    const codex = harness({ default_model: 'a', models: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', blocked: true, reason: 'Ended' }] })
    expect(modelRows({ tool: 'codex', model: 'old' }, codex, null)).toEqual([{ value: '', label: 'Default (A)' }, { value: 'old', label: 'old' }, { value: 'a', label: 'A' }, { value: 'b', label: 'B', disabled: true, description: 'Ended' }])
    // What the agent answered when asked, for a list that did not have it.
    expect(modelRows({ tool: 'codex' }, harness({}), { ok: true, default_model: 'GPT-9', models: [{ id: 'gpt-9', label: 'GPT-9' }] })![0]).toEqual({ value: '', label: 'Default (GPT-9)' })
  })
  it('has no model rows for a brain without a choice, but keeps the saved one when the list cannot be read', () => {
    expect(modelRows({ runs_on: 'dock/form' }, harness({ id: 'dock/form', kind: 'agent', models: [] }), null)).toBeNull()
    expect(modelRows({ tool: 'codex', model: 'old' }, harness({}), { ok: false })!.map((row) => row.value)).toEqual(['', 'old'])
  })

  const echo = harness({ id: 'dock/echo', name: 'Echo', kind: 'agent', models: [{ id: 'fast', label: 'Fast' }] })
  it('has one row per brain, greys one that is not ready and keeps the chosen one that is gone', () => {
    const down = harness({ id: 'dock/crew', name: 'Crew', kind: 'agent', available: false, reason: 'Crew needs a key' })
    expect(brainRows([harness({ models: [{ id: 'a', label: 'A' }] }), echo, down], { runs_on: 'dock/crew', model: 'big' })).toEqual({
      agents: [{ value: 'brain:codex', label: 'Codex' }],
      external: [{ value: 'runs-on:dock/echo', label: 'Echo' }, { value: 'runs-on:dock/crew', label: 'Crew', disabled: true, description: 'Crew needs a key' }],
    })
    expect(brainRows([harness({})], { runs_on: 'dock/echo' }).external).toEqual([{ value: 'runs-on:dock/echo', label: 'echo', description: 'Not available', disabled: true }])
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
