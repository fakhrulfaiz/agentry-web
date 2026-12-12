import { createServer, request, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Readable } from 'node:stream'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { gzipJson } from '../../server-gzip.mjs'

const body = JSON.stringify({ data: 'agent instructions '.repeat(20_000) })

/** What a browser gets from a server that answers with `write` behind the gzip step. */
async function answer(write: (res: ServerResponse) => void, path = '/api/agentry/agents', acceptEncoding = 'gzip, br') {
  const server = createServer((req, res) => { gzipJson(req, res); write(res) })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    return await new Promise<{ headers: Record<string, unknown>, body: Buffer }>((resolve, reject) => {
      request({ port: (server.address() as AddressInfo).port, host: '127.0.0.1', path, headers: { 'accept-encoding': acceptEncoding } }, (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }))
      }).on('error', reject).end()
    })
  } finally {
    server.close()
  }
}

/** How Next writes a route's response. */
const route = (type: string) => (res: ServerResponse) => {
  res.setHeader('content-type', type)
  res.write(body.slice(0, 1000))
  res.end(body.slice(1000))
}
/** How the dev forwarder writes one: raw header pairs, then a pipe. */
const forwarded = (res: ServerResponse) => {
  res.writeHead(200, ['Content-Type', 'application/json', 'Content-Length', String(body.length), 'Set-Cookie', 'a=1', 'Set-Cookie', 'b=2'])
  Readable.from([body.slice(0, 100_000), body.slice(100_000)]).pipe(res)
}

describe('gzipJson', () => {
  it.each([['a route response', route('application/json')], ['a forwarded response', forwarded]])('gzips %s', async (_name, write) => {
    const got = await answer(write)
    expect(got.headers['content-encoding']).toBe('gzip')
    expect(got.body.byteLength).toBeLessThan(body.length / 5)
    expect(gunzipSync(got.body).toString('utf8')).toBe(body)
  })

  it('keeps repeated headers of a forwarded response', async () => {
    expect((await answer(forwarded)).headers['set-cookie']).toEqual(['a=1', 'b=2'])
  })

  it.each([
    ['an event stream', route('text/event-stream'), '/api/agentry/x', 'gzip'],
    ['a page', route('application/json'), '/kanban', 'gzip'],
    ['a client without gzip', route('application/json'), '/api/agentry/agents', 'identity'],
  ])('leaves %s as it is', async (_name, write, path, accept) => {
    const got = await answer(write, path, accept)
    expect(got.headers['content-encoding']).toBeUndefined()
    expect(got.body.toString('utf8')).toBe(body)
  })
})
