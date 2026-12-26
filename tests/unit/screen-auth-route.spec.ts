import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const credential = vi.hoisted(() => vi.fn())
vi.mock('@/server/require-auth', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/server/require-auth')>()), requireCredential: credential }))
vi.mock('@/config/env', () => ({ getConfig: () => ({ apiUrl: 'http://api.test' }) }))

const { GET } = await import('../../app/api/internal/screen-auth/route')
const call = (query: string, secret?: string) =>
  GET(new Request(`http://127.0.0.1:3000/api/internal/screen-auth?${query}`, { headers: secret ? { 'x-agentry-internal': secret } : {} }))

beforeEach(() => { process.env.AGENTRY_WEB_INTERNAL_SECRET = 's3cret'; credential.mockReset() })
afterEach(() => { delete process.env.AGENTRY_WEB_INTERNAL_SECRET })

describe('internal screen-auth route', () => {
  it('is a 404 without the right secret and never reads the session', async () => {
    expect((await call('environment=env_1')).status).toBe(404)
    expect((await call('environment=env_1', 'wrong')).status).toBe(404)
    expect(credential).not.toHaveBeenCalled()
  })
  it('rejects a bad environment id, and returns the upstream address and headers for a good one', async () => {
    expect((await call('environment=../x', 's3cret')).status).toBe(400)
    expect((await call('environment=abc', 's3cret')).status).toBe(400)
    credential.mockResolvedValue({ session: {}, authorization: 'Bearer k' })
    const res = await call('environment=env_1', 's3cret')
    expect(res.status).toBe(200)
    const body = await res.json() as { url: string; headers: Record<string, string> }
    expect(body.url).toBe('http://api.test/v1/agents/screen-socket?environment_id=env_1')
    expect(body.headers.authorization).toBe('Bearer k')
  })
  it('gives the address of a shared window, live or for control, and of nothing else', async () => {
    credential.mockResolvedValue({ session: {}, authorization: 'Bearer k' })
    const url = async (query: string) => ((await (await call(query, 's3cret')).json()) as { url?: string }).url
    expect(await url('computer=cmp_a1&window=win_b2&kind=control')).toBe('http://api.test/v1/agents/computers/view-socket?computer_id=cmp_a1&window=win_b2&kind=control')
    for (const bad of ['computer=cmp_a1&window=win_b2', 'computer=cmp_a1&window=../x&kind=live', 'computer=x&window=win_b2&kind=live']) expect((await call(bad, 's3cret')).status).toBe(400)
  })
})
