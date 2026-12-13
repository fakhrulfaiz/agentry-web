import { describe, expect, it } from 'vitest'
import {
  CANVAS_H,
  CANVAS_W,
  CEO_OFFICE,
  DESK_CAPACITY,
  DESK_W,
  DIVIDER_X,
  REST_FURNITURE,
  REST_SEATS,
  buildWorkstations,
  toWorld,
} from '@/ui/bots/office/layout'
import { SHOWN_STANDS, standPosition } from '@/ui/bots/office/decor-layout'
import { rackPosition, SHOWN_RACKS } from '@/ui/bots/office/racks'
import { STATIONS } from '@/ui/bots/office/station-spots'

const open = (ids: string[]) => [{ id: '', name: 'Bots', botIds: ids }]
const inside = (x: number, y: number) => x > 30 && x < CANVAS_W - 30 && y > 30 && y < CANVAS_H - 30

describe('bot office layout', () => {
  it('seats the CEO at the executive desk and the others at their departments desks', () => {
    const stations = buildWorkstations(open(['bot_1', 'bot_2', 'ceo']), 'ceo')
    expect(stations).toHaveLength(3)
    const ceo = stations.find((s) => s.agentId === 'ceo')!
    expect(ceo.isExecutive).toBe(true)
    expect(ceo).toMatchObject({ deskX: 200, deskY: 170 })
    const employees = stations.filter((s) => !s.isExecutive)
    expect(employees[0]!.id).toBe('desk-0')
    expect(employees[0]!.deskY).toBe(820)
  })

  it('maps canvas coordinates to centred world units', () => {
    expect(toWorld(CANVAS_W / 2, CANVAS_H / 2)).toEqual([0, 0, 0])
    const [x, , z] = toWorld(CEO_OFFICE.minX, CEO_OFFICE.minY)
    expect(x).toBeCloseTo(-16.38)
    expect(z).toBeCloseTo(-10.44)
  })

  it('keeps the lounge east of the partition with at least 30 distinct rest seats', () => {
    expect(REST_FURNITURE.filter((f) => f.type === 'beanbag')).toHaveLength(6)
    expect(REST_SEATS.length).toBeGreaterThanOrEqual(30)
    expect(REST_SEATS.every((s) => s.x > DIVIDER_X)).toBe(true)
    expect(new Set(REST_SEATS.map((seat) => `${seat.x},${seat.y}`)).size).toBe(REST_SEATS.length)
  })

  it('puts every station, rack, stand and desk inside the room', () => {
    const places = [
      ...STATIONS,
      ...Array.from({ length: SHOWN_RACKS }, (_, i) => rackPosition(i)),
      ...Array.from({ length: SHOWN_STANDS }, (_, i) => standPosition(i)),
      ...buildWorkstations(open(Array.from({ length: 22 }, (_, i) => `b${i}`)), null).flatMap((w) => [
        { x: w.deskX, y: w.deskY },
        { x: w.deskX + DESK_W, y: w.deskY },
        { x: w.seatX, y: w.seatY },
      ]),
    ]
    for (const p of places) expect(inside(p.x, p.y)).toBe(true)
  })
})

describe('a big team', () => {
  it('gives only DESK_CAPACITY bots a desk', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `bot-${i}`)
    expect(buildWorkstations(open(ids), 'bot-0')).toHaveLength(DESK_CAPACITY + 1)
  })
})
