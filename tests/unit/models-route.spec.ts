import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeCookieStore, mockState, testConfig } from '../helpers/next-mocks'

vi.mock('next/headers', async () => {
  const h = await import('../helpers/next-mocks')
  return { cookies: async () => h.mockState.store, headers: async () => h.mockState.headers }
})
vi.mock('@/config/env', async () => {
  const h = await import('../helpers/next-mocks')
  return { getConfig: () => h.mockState.config }
})

const { GET } = await import('../../app/api/models/route')
const { getSession } = await import('@/server/session')

const KEY = 'agk_test'
const fetchMock = vi.fn<typeof fetch>()

async function signIn() {
  const session = await getSession()
  session.credential = { kind: 'apikey', key: KEY }
  session.identity = { owner: '', roles: [], displayName: 'API key user' }
  session.csrf = 'c'
  await session.save()
  mockState.store = mockState.store.next()
}

const ok = (...ids: string[]) => ids.map((id) => ({ id, available: true }))
const call = (query = '') => GET(new Request(`http://web.test/api/models${query}`))
const agents = (...models: string[]) =>
  Response.json({ object: 'list', data: models.map((model, i) => ({ id: `a${i}`, object: 'agent', model })), has_more: false })

beforeEach(async () => {
  mockState.store = new FakeCookieStore()
  mockState.config = testConfig({ models: ['m-default', 'm-other'] })
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  await signIn()
})
afterEach(() => vi.unstubAllGlobals())

describe('GET /api/models', () => {
  it('lists configured models first, then distinct saved-agent models', async () => {
    fetchMock.mockResolvedValue(agents('m-saved', 'm-other', 'm-saved', 'm-new'))
    const res = await call()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ models: ok('m-default', 'm-other', 'm-saved', 'm-new') })
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('http://agentry.test/v1/agents?limit=100')
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${KEY}`)
    expect(new Headers(init?.headers).get('openai-beta')).toBe('agents=v1')
  })

  it('answers 401 without a session', async () => {
    mockState.store = new FakeCookieStore()
    const res = await call()
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'signed_out' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('clears the session when Agentry answers 401', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: {} }, { status: 401 }))
    const res = await call()
    expect(res.status).toBe(401)
    mockState.store = mockState.store.next()
    expect((await getSession()).credential).toBeUndefined()
  })

  it('falls back to the configured list when Agentry fails, and 502 without one', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    expect(await (await call()).json()).toEqual({ models: ok('m-default', 'm-other') })

    mockState.config = testConfig({ models: [] })
    fetchMock.mockResolvedValue(Response.json({ error: {} }, { status: 503 }))
    const res = await call()
    expect(res.status).toBe(502)
  })

  it('keeps a model of a provider without a key, unavailable, with the reason', async () => {
    const reason = 'No API key for DeepSeek'
    fetchMock.mockImplementation(async (url) => (String(url).includes('model-providers')
      ? Response.json({ data: [{ models: [{ id: 'm-default', available: false, reason }, { id: 'ds', available: false, reason }] }] })
      : agents('m-saved')))
    expect(await (await call()).json()).toEqual({ models: [
      { id: 'm-default', available: false, reason }, { id: 'm-other', available: true }, { id: 'ds', available: false, reason }, { id: 'm-saved', available: true },
    ] })
  })

  describe('kinds', () => {
    const answer = (url: string) => (url.includes('model-providers')
      ? Response.json({ data: [{ models: ok('m-chat', 'typesafe/jev-1.13'), model_kinds: { 'typesafe/jev-1.13': 'decision' } }] })
      : agents('m-saved'))
    beforeEach(() => { fetchMock.mockImplementation(async (url) => answer(String(url))) })

    it('offers chat models only unless asked for more', async () => {
      expect(await (await call()).json()).toEqual({ models: ok('m-default', 'm-other', 'm-chat', 'm-saved') })
    })

    it('adds decision models when asked, and leaves chat models out when only they are asked for', async () => {
      expect((await (await call('?kinds=chat,decision')).json() as { models: Array<{ id: string }> }).models.map((m) => m.id)).toContain('typesafe/jev-1.13')
      expect(await (await call('?kinds=decision')).json()).toEqual({ models: ok('typesafe/jev-1.13') })
    })
  })

  it('marks a saved agent\'s DeepSeek model unusable when the server has no DeepSeek key, without adding models nobody chose', async () => {
    mockState.config = testConfig({ models: [] })
    const reason = 'No API key for DeepSeek'
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => (String(url).includes('/model-providers')
      ? Response.json({ data: [{ models: [{ id: 'mine', available: true }] }], built_in_models: [{ id: 'deepseek-flash', available: false, reason }, { id: 'deepseek-pro', available: false, reason }] })
      : agents('deepseek-flash'))))
    expect(await (await call()).json()).toEqual({ models: [{ id: 'mine', available: true }, { id: 'deepseek-flash', available: false, reason }] })
  })
})
