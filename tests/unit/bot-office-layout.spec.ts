import { describe, expect, it } from 'vitest'
import { deskSeatForIndex, officeDesks } from '@/ui/bots/office/layout'
import { botShapeFor } from '@/ui/bots/office/bot-shape'

describe('bot office layout', () => {
  it('returns deterministic desk positions and overflow positions', () => {
    expect(officeDesks(2)).toHaveLength(2)
    const first = deskSeatForIndex(0)
    expect(first.x).toEqual(expect.any(Number))
    expect(first.z).toEqual(expect.any(Number))
    expect(Number.isNaN(deskSeatForIndex(20).z)).toBe(false)
  })

  it('maps a bot id to a stable shape/color', () => {
    const a = botShapeFor('bot_1', 'Alpha')
    const b = botShapeFor('bot_1', 'Alpha')
    expect(a).toEqual(b)
    expect(['box', 'capsule', 'sphere']).toContain(a.shape)
    expect(a.color).toMatch(/^#/)
  })
})
