import { describe, expect, test } from 'vitest'
import nextConfig from '../../next.config'

describe('Next.js development configuration', () => {
  test('allows dev resources to be requested from 127.0.0.1', () => {
    expect(nextConfig.allowedDevOrigins).toContain('127.0.0.1')
  })
})
