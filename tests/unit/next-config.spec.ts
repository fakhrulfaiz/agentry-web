import { describe, expect, test } from 'vitest'
import nextConfig from '../../next.config'

describe('Next.js development configuration', () => {
  test('allows dev resources to be requested from 127.0.0.1', () => {
    expect(nextConfig.allowedDevOrigins).toContain('127.0.0.1')
  })
})

describe('mini-app frame headers', () => {
  const rules = async () => await nextConfig.headers!()
  const csp = (rule: { headers: { key: string; value: string }[] }) => rule.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? ''

  test('the frame page has its own strict CSP and the app-wide CSP does not match it', async () => {
    const all = await rules()
    const frame = all.find((r) => r.source === '/app-frame.html')!
    expect(csp(frame)).toContain("connect-src 'none'")
    expect(csp(frame)).toContain("default-src 'none'")
    const catchAll = all.find((r) => r.source.startsWith('/:path'))!
    // The catch-all excludes the page by path: `app-frame.html` is in its negative lookahead.
    const re = new RegExp(`^${catchAll.source.replace('/:path', '/').replace(/^\//, '').replace(/^\/?\(/, '(')}$`)
    expect(re.test('app-frame.html')).toBe(false)
    expect(re.test('chat')).toBe(true)
  })
})
