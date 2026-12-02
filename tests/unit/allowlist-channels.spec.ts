import { describe, expect, it } from 'vitest'
import { isAllowed } from '@/server/allowlist'

describe('allow-list: channels', () => {
  it('allows catalog, paired accounts and one-time pairing', () => {
    expect(isAllowed('GET', '/agents/channels/catalog')).toBe(true)
    expect(isAllowed('GET', '/agents/channels/config')).toBe(true)
    expect(isAllowed('POST', '/agents/channels/adapters/telegram')).toBe(true)
    expect(isAllowed('DELETE', '/agents/channels/adapters/telegram')).toBe(true)
    expect(isAllowed('GET', '/agents/channels')).toBe(true)
    expect(isAllowed('POST', '/agents/channels/pair-codes')).toBe(true)
    expect(isAllowed('DELETE', `/agents/channels/chb_${'a'.repeat(32)}`)).toBe(true)
  })

  it('rejects unknown channel routes and methods', () => {
    expect(isAllowed('POST', '/agents/channels')).toBe(false)
    expect(isAllowed('GET', `/agents/channels/chb_${'a'.repeat(32)}`)).toBe(false)
    expect(isAllowed('PUT', `/agents/channels/chb_${'a'.repeat(32)}`)).toBe(false)
    expect(isAllowed('POST', '/agents/channels/telegram/config')).toBe(false)
    expect(isAllowed('GET', '/agents/channels/adapters/telegram')).toBe(false)
  })
})
