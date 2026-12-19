import { describe, expect, it } from 'vitest'
import { isAllowed } from '@/server/allowlist'

describe('features allow-list', () => {
  it('lets GET agents/features through and refuses writes', () => {
    expect(isAllowed('GET', '/agents/features')).toBe(true)
    expect(isAllowed('POST', '/agents/features')).toBe(false)
    expect(isAllowed('DELETE', '/agents/features')).toBe(false)
  })
  it('does not route an agent id "features" as an agent', () => {
    expect(isAllowed('GET', '/agents/features/sessions')).toBe(false)
    expect(isAllowed('DELETE', '/agents/features')).toBe(false)
  })
})
