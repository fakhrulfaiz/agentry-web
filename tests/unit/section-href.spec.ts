import { describe, expect, it } from 'vitest'
import { sectionHref } from '@/ui/shell/section-href'

describe('sectionHref', () => {
  it('keeps Chat mode paths as they are', () => {
    expect(sectionHref('/scheduled/x', false)).toBe('/scheduled/x')
  })
  it('puts pages under /bots in Bot mode, using the bots\' names for three of them', () => {
    expect(sectionHref('/scheduled/x/edit', true)).toBe('/bots/scheduled/x/edit')
    expect(sectionHref('/artifacts', true)).toBe('/bots/files')
    expect(sectionHref('/plugins?tab=skills', true)).toBe('/bots/apps?tab=skills')
    expect(sectionHref('/sandboxes/env_1', true)).toBe('/bots/computers/env_1')
    expect(sectionHref('/published', true)).toBe('/bots/published')
  })
  it('leaves the root alone', () => {
    expect(sectionHref('/', true)).toBe('/')
  })
})
