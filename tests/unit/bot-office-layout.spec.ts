import { describe, expect, it } from 'vitest'
import {
  CEO_OFFICE,
  REST_FURNITURE,
  REST_SEATS,
  buildWorkstations,
  toWorld,
} from '@/ui/bots/office/layout'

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
    expect(REST_SEATS.length).toBeGreaterThanOrEqual(6)
    expect(REST_FURNITURE.filter((f) => f.type === 'beanbag')).toHaveLength(6)
    expect(REST_SEATS.every((s) => s.x > 1180)).toBe(true)
  })
})

describe('a big team', () => {
  it('gives only DESK_CAPACITY bots a desk, and every resting bot its own spot', async () => {
    const { buildWorkstations, DESK_CAPACITY, REST_SEATS } = await import('@/ui/bots/office/layout')
    const ids = Array.from({ length: 30 }, (_, i) => `bot-${i}`)
    expect(buildWorkstations(ids, 'bot-0')).toHaveLength(DESK_CAPACITY + 1)
    const spots = new Set(REST_SEATS.map((seat) => `${seat.x},${seat.y}`))
    expect(spots.size).toBe(REST_SEATS.length)
    expect(REST_SEATS.length).toBeGreaterThanOrEqual(30)
  })
})
