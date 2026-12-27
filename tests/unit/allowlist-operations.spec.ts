import { describe, expect, it } from 'vitest'
import { isAllowed } from '@/server/allowlist'
import { relay } from '@/server/upstream'

const ALLOWED: Array<[string, string]> = [
  ['GET', '/agents/storage'],
  ['POST', '/agents/storage/clear'],
  ['GET', '/agents/storage/auto-delete'],
  ['PUT', '/agents/storage/auto-delete'],
  ['GET', '/agents/monitoring/health'],
  ['GET', '/agents/monitoring/logs'],
  ['DELETE', '/agents/monitoring/logs'],
  ['GET', '/agents/monitoring/logs/download'],
  ['GET', '/agents/monitoring/logs/settings'],
  ['PUT', '/agents/monitoring/logs/settings'],
  ['GET', '/agents/monitoring/tracing'],
  ['PUT', '/agents/monitoring/tracing'],
  ['POST', '/agents/monitoring/tracing/test'],
  ['GET', '/agents/monitoring/metrics'],
  ['POST', '/agents/monitoring/metrics'],
]

describe('storage and monitoring routes', () => {
  it.each(ALLOWED)('allows %s %s', (method, path) => {
    expect(isAllowed(method, path)).toBe(true)
  })

  // Nothing wider: not the metrics text, not other methods, and `storage` / `monitoring` are never agent ids.
  it.each([
    ['GET', '/metrics'],
    ['POST', '/agents/storage'],
    ['DELETE', '/agents/storage'],
    ['GET', '/agents/monitoring'],
    ['DELETE', '/agents/monitoring'],
    ['GET', '/agents/storage/clear'],
    ['DELETE', '/agents/storage/auto-delete'],
    ['POST', '/agents/monitoring/logs'],
    ['DELETE', '/agents/monitoring/logs/download'],
    ['DELETE', '/agents/monitoring/tracing'],
    ['PUT', '/agents/monitoring/health'],
  ])('rejects %s %s', (method, path) => {
    expect(isAllowed(method, path)).toBe(false)
  })

  it('passes a download through with its type and file name', () => {
    const upstream = new Response('{}\n', { headers: { 'content-type': 'application/x-ndjson', 'content-disposition': 'attachment; filename="agentry-logs.jsonl"' } })
    const res = relay(upstream)
    expect(res.headers.get('content-type')).toBe('application/x-ndjson')
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="agentry-logs.jsonl"')
  })
})
