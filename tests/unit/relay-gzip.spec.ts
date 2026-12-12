import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { relay } from '@/server/upstream'

const body = JSON.stringify({ data: 'agent instructions '.repeat(500) })
const json = () => new Response(body, { headers: { 'content-type': 'application/json' } })
const bytes = async (res: Response) => Buffer.from(await res.arrayBuffer())

describe('relay compression', () => {
  it('gzips JSON for a browser that accepts it', async () => {
    const res = relay(json(), {}, 'gzip, br')
    expect(res.headers.get('content-encoding')).toBe('gzip')
    expect(res.headers.get('vary')).toBe('accept-encoding')
    const got = await bytes(res)
    expect(got.byteLength).toBeLessThan(body.length / 5)
    expect(gunzipSync(got).toString('utf8')).toBe(body)
  })

  it('leaves JSON plain without accept-encoding', async () => {
    const res = relay(json())
    expect(res.headers.get('content-encoding')).toBeNull()
    expect((await bytes(res)).toString('utf8')).toBe(body)
  })

  it('never compresses an event stream', () => {
    const res = relay(new Response('data: 1\n\n', { headers: { 'content-type': 'text/event-stream' } }), {}, 'gzip')
    expect(res.headers.get('content-encoding')).toBeNull()
  })
})
