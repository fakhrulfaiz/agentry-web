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

describe('allow-list: machines (admin)', () => {
  it('allows who-am-i and the admin machine and limit routes', () => {
    expect(isAllowed('GET', '/agents/me')).toBe(true)
    expect(isAllowed('GET', '/agents/admin/machines')).toBe(true)
    expect(isAllowed('POST', '/agents/admin/machines')).toBe(true)
    expect(isAllowed('POST', '/agents/admin/machines/test')).toBe(true)
    expect(isAllowed('PUT', '/agents/admin/machines/place_abc')).toBe(true)
    expect(isAllowed('DELETE', '/agents/admin/machines/place_abc')).toBe(true)
    expect(isAllowed('PUT', '/agents/admin/sandbox-limits')).toBe(true)
    expect(isAllowed('GET', '/agents/admin/desktop-settings')).toBe(true)
    expect(isAllowed('PUT', '/agents/admin/desktop-settings')).toBe(true)
    expect(isAllowed('DELETE', '/agents/admin/desktop-settings')).toBe(false)
    expect(isAllowed('GET', '/agents/admin/sandbox-overview')).toBe(true)
  })

  it('rejects other methods and unknown admin routes', () => {
    expect(isAllowed('PUT', '/agents/admin/machines/test')).toBe(false)
    expect(isAllowed('POST', '/agents/me')).toBe(false)
    expect(isAllowed('GET', '/agents/admin/sandboxes')).toBe(false)
    expect(isAllowed('GET', '/agents/admin')).toBe(false)
  })
})

describe('desktop screen rules', () => {
  const base = '/agents/environments/env_1/ports/6081'
  it('allows the stream and control, and the dotted names only at the last segment', () => {
    expect(isAllowed('GET', `${base}/stream.mjpg`)).toBe(true)
    expect(isAllowed('GET', `${base}/control`)).toBe(true)
    expect(isAllowed('POST', `${base}/control`)).toBe(true)
    expect(isAllowed('POST', `${base}/stream.mjpg`)).toBe(false)
    expect(isAllowed('GET', '/agents/environments/env_1/ports/8080/stream.mjpg')).toBe(false)
    expect(isAllowed('GET', '/agents/stream.mjpg')).toBe(false)
    expect(isAllowed('GET', '/agents/environments/stream.mjpg/ports/6081/control')).toBe(false)
  })
})
