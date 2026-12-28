import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeCookieStore, mockState, testConfig } from '../helpers/next-mocks'

vi.mock('next/headers', async () => {
  const h = await import('../helpers/next-mocks')
  return { cookies: async () => h.mockState.store, headers: async () => h.mockState.headers }
})
vi.mock('@/config/env', async () => {
  const h = await import('../helpers/next-mocks')
  return { getConfig: () => h.mockState.config }
})

const { GET } = await import('../../app/api/auth/csrf-token/route')
const { getSession } = await import('@/server/session')

const call = (site?: string) => GET(new Request('http://web.test/api/auth/csrf-token', { headers: site === undefined ? {} : { 'sec-fetch-site': site } }))

beforeEach(() => {
  mockState.store = new FakeCookieStore()
  mockState.config = testConfig()
})

describe('GET /api/auth/csrf-token', () => {
  it('gives the token only to a signed-in request of this origin', async () => {
    expect((await call('same-origin')).status).toBe(401)
    const session = await getSession()
    session.credential = { kind: 'apikey', key: 'sk-key' }
    session.csrf = 't0ken'
    await session.save()
    mockState.store = mockState.store.next()
    for (const site of [undefined, 'cross-site', 'same-site', 'none']) expect((await call(site)).status).toBe(403)
    const res = await call('same-origin')
    expect(await res.json()).toEqual({ token: 't0ken' })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })
})
