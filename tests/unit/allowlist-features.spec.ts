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

describe('computer use settings allow-list', () => {
  const id = 'a'.repeat(64)
  it('lets the apps list, revoke and system input through', () => {
    expect(isAllowed('GET', '/agents/screen')).toBe(true)
    expect(isAllowed('POST', '/agents/screen')).toBe(false)
    expect(isAllowed('GET', '/agents/screen/apps')).toBe(true)
    expect(isAllowed('DELETE', `/agents/screen/apps/${id}`)).toBe(true)
    expect(isAllowed('GET', '/agents/screen/system-input')).toBe(true)
    expect(isAllowed('POST', '/agents/screen/system-input')).toBe(true)
  })
  it('refuses the rest', () => {
    expect(isAllowed('POST', '/agents/screen/apps')).toBe(false)
    expect(isAllowed('GET', `/agents/screen/apps/${id}`)).toBe(false)
    expect(isAllowed('DELETE', '/agents/screen/system-input')).toBe(false)
    expect(isAllowed('POST', '/agents/screen')).toBe(false)
  })
})
