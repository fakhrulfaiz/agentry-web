import { describe, expect, it } from 'vitest'
import type { WorkflowNode } from '@/api/types'
import { summary, tookWords } from '@/ui/workflows/node-look'

const llm = (fields: WorkflowNode['fields']): WorkflowNode => ({ id: 'r', kind: 'llm', at: { x: 0, y: 0 }, fields })

describe('model step look', () => {
  it('names the mode on the card', () => {
    expect(summary(llm({ mode: 'decide', prompt: 'Route it' }), [])).toBe('Decide: Route it')
    expect(summary(llm({ prompt: 'Say hi' }), [])).toBe('Say hi')
  })

  it('says every branch a step took, and reads old records with one branch', () => {
    expect(tookWords({ branch: 'a', branches: ['a', 'c'] })).toBe('a, c')
    expect(tookWords({ branch: 'yes' })).toBe('yes')
    expect(tookWords({ branch: null })).toBe('')
  })
})
