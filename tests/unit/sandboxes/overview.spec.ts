import { describe, expect, it } from 'vitest'
import { blockedHostCount } from '@/ui/sandboxes/overview'

describe('blockedHostCount', () => {
  it('counts only blocked hosts', () => {
    expect(blockedHostCount([{ allowed: true }, { allowed: false }, { allowed: false }])).toBe(2)
    expect(blockedHostCount([])).toBe(0)
  })
})
