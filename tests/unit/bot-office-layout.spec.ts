import { describe, expect, it } from 'vitest'
import {
  CEO_OFFICE,
  REST_FURNITURE,
  REST_SEATS,
  buildWorkstations,
  toWorld,
} from '@/ui/bots/office/layout'
import { botShapeFor } from '@/ui/bots/office/bot-shape'

describe('bot office layout (Hermes canvas space)', () => {
  it('places employees on the 5-column grid and the CEO at the executive desk', () => {
    const stations = buildWorkstations(['bot_1', 'bot_2', 'ceo'], 'ceo')
    expect(stations).toHaveLength(3)
    const ceo = stations.find((s) => s.agentId === 'ceo')!
    expect(ceo.isExecutive).toBe(true)
    expect(ceo.deskX).toBe(300)
    expect(ceo.deskY).toBe(1390)
    const employees = stations.filter((s) => !s.isExecutive)
    expect(employees[0]).toMatchObject({ deskX: 145, deskY: 300 })
    expect(employees[1]).toMatchObject({ deskX: 355, deskY: 300 })
    // CEO is removed from the grid, so no gap: first employee takes desk-0.
    expect(employees[0]!.id).toBe('desk-0')
  })

  it('keeps overflow desks in rows beyond the visible grid', () => {
    const stations = buildWorkstations(Array.from({ length: 20 }, (_, i) => `b${i}`), null)
    expect(stations).toHaveLength(20)
    expect(stations[19]).toMatchObject({ deskX: 985, deskY: 1020 })
  })

  it('maps canvas coordinates to centered world units at SCALE 0.018', () => {
    expect(toWorld(900, 900)).toEqual([0, 0, 0])
    const [x, , z] = toWorld(CEO_OFFICE.minX, CEO_OFFICE.minY)
    expect(x).toBeCloseTo(-15.48)
    expect(z).toBeCloseTo(4.5)
  })

  it('has rest-room beanbags and furniture east of the partition', () => {
    expect(REST_SEATS).toHaveLength(6)
    expect(REST_FURNITURE.filter((f) => f.type === 'beanbag')).toHaveLength(6)
    expect(REST_SEATS.every((s) => s.x > 1180)).toBe(true)
  })

  it('maps a bot id to a stable shape/color', () => {
    const a = botShapeFor('bot_1', 'Alpha')
    const b = botShapeFor('bot_1', 'Alpha')
    expect(a).toEqual(b)
    expect(['box', 'capsule', 'sphere']).toContain(a.shape)
    expect(a.color).toMatch(/^#/)
  })
})
