import { describe, expect, it } from 'vitest'
import { agentToForm, emptyForm, formToParams } from '@/agents/form'
import type { OAIAgent } from '@/api/types'

describe('a saved agent brain in the form', () => {
  const base = { id: 'a', name: 'A', model: 'm' } as OAIAgent
  it('follows the default when unset, and sends a brain only when one is chosen', () => {
    expect(agentToForm(base).brain).toBe('default')
    expect('brain' in formToParams(emptyForm('m'))).toBe(false)
    expect(formToParams({ ...emptyForm('m'), brain: { tool: 'codex', model: null } }).brain).toEqual({ tool: 'codex', model: null })
    expect(formToParams({ ...emptyForm('m'), brain: null }).brain).toBeNull()
    expect(agentToForm({ ...base, brain: null }).brain).toBeNull()
  })
})
