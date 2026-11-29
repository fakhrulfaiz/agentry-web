import { describe, expect, it } from 'vitest'
import { isAllowed } from '@/server/allowlist'

const NOTE = `note_${'a'.repeat(32)}`
const SKILL = `skill_${'b'.repeat(32)}`

describe('allow-list: self-learning', () => {
  it('allows availability and an agent\'s learning routes', () => {
    expect(isAllowed('GET', '/agents/learning')).toBe(true)
    expect(isAllowed('GET', '/agents/agent_1/learning')).toBe(true)
    expect(isAllowed('DELETE', '/agents/agent_1/learning')).toBe(true)
    expect(isAllowed('POST', '/agents/agent_1/learning/notes')).toBe(true)
    expect(isAllowed('PATCH', `/agents/agent_1/learning/notes/${NOTE}`)).toBe(true)
    expect(isAllowed('DELETE', `/agents/agent_1/learning/notes/${NOTE}`)).toBe(true)
    expect(isAllowed('POST', `/agents/agent_1/learning/skills/${SKILL}/approve`)).toBe(true)
    expect(isAllowed('DELETE', `/agents/agent_1/learning/skills/${SKILL}`)).toBe(true)
    expect(isAllowed('POST', `/agents/agent_1/learning/skills/${SKILL}/move-to-library`)).toBe(true)
  })

  it('allows the Phase 3 routes: patch review, versions, rollback, lock and pin, restore, learn, usage', () => {
    const base = `/agents/agent_1/learning/skills/${SKILL}`
    expect(isAllowed('GET', '/agents/learning/usage')).toBe(true)
    expect(isAllowed('GET', '/agents/agent_1/learning/activity')).toBe(true)
    expect(isAllowed('POST', '/agents/agent_1/learning/activity')).toBe(false)
    expect(isAllowed('PATCH', base)).toBe(true)
    expect(isAllowed('POST', `${base}/patch/approve`)).toBe(true)
    expect(isAllowed('DELETE', `${base}/patch`)).toBe(true)
    expect(isAllowed('GET', `${base}/versions`)).toBe(true)
    expect(isAllowed('POST', `${base}/rollback`)).toBe(true)
    expect(isAllowed('POST', `${base}/restore`)).toBe(true)
    expect(isAllowed('POST', '/agents/agent_1/learning/learn')).toBe(true)
    expect(isAllowed('PUT', `${base}/rollback`)).toBe(false)
    expect(isAllowed('GET', `${base}/patch`)).toBe(false)
    expect(isAllowed('POST', '/agents/learning/usage')).toBe(false)
    expect(isAllowed('POST', '/agents/agent_1/learning/skills/abc/rollback')).toBe(false)
  })

  it('rejects other methods, bad ids and unknown learning paths', () => {
    expect(isAllowed('POST', '/agents/learning')).toBe(false)
    expect(isAllowed('PATCH', '/agents/agent_1/learning')).toBe(false)
    expect(isAllowed('PATCH', '/agents/agent_1/learning/notes/abc')).toBe(false)
    expect(isAllowed('DELETE', '/agents/agent_1/learning/skills/abc')).toBe(false)
    expect(isAllowed('GET', '/agents/agent_1/learning/notes')).toBe(false)
    expect(isAllowed('POST', '/agents/agent_1/learning/skills')).toBe(false)
    expect(isAllowed('POST', '/agents/agent_1/learning/other')).toBe(false)
  })
})
