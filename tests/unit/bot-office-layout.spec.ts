import { describe, expect, it } from 'vitest'
import {
  CANVAS_H,
  CANVAS_W,
  CEO_OFFICE,
  DESK_W,
  DIVIDER_X,
  REST_FURNITURE,
  buildWorkstations,
  frontZ,
  restSeats,
  roomDepth,
  toWorld,
  WORLD_H,
  interiorWalls,
} from '@/ui/bots/office/layout'
import { NORTH_STANDS, standDepth, standPosition } from '@/ui/bots/office/decor-layout'
import { planDesks } from '@/ui/bots/office/desk-plan'
import { RACK_WIDTH, rackPosition } from '@/ui/bots/office/racks'
import { buildOfficeColliders } from '@/ui/bots/office/colliders'
import { STATIONS } from '@/ui/bots/office/station-spots'

const open = (ids: string[]) => [{ id: '', name: 'Bots', botIds: ids }]
const inside = (x: number, y: number, depth = CANVAS_H) => x > 30 && x < CANVAS_W - 30 && y > 30 && y < depth - 30

const REST_SEATS = restSeats(CANVAS_H)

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
    const depth = roomDepth({ deskRows: planDesks(open(Array.from({ length: 22 }, (_, i) => `b${i}`))).rows, racks: 10, stands: 4 })
    const places = [
      ...STATIONS,
      ...Array.from({ length: 10 }, (_, i) => rackPosition(i)),
      ...Array.from({ length: NORTH_STANDS }, (_, i) => standPosition(i, CANVAS_H)),
      ...buildWorkstations(open(Array.from({ length: 22 }, (_, i) => `b${i}`)), null).flatMap((w) => [
        { x: w.deskX, y: w.deskY },
        { x: w.deskX + DESK_W, y: w.deskY },
        { x: w.seatX, y: w.seatY },
      ]),
    ]
    for (const p of places) expect(inside(p.x, p.y, depth)).toBe(true)
  })
})

const ids = (n: number) => Array.from({ length: n }, (_, i) => `bot-${i}`)
const groupsOf = (sizes: number[]) => sizes.map((n, g) => ({ id: g === 0 ? '' : `d${g}`, name: `d${g}`, botIds: ids(n).map((id) => `${g}-${id}`) }))
const deskBoxes = (stations: ReturnType<typeof buildWorkstations>) =>
  stations.filter((w) => !w.isExecutive).map((w) => ({ x: w.deskX, y: w.deskY - 40, w: DESK_W, h: 60 }))
const apart = (a: { x: number; y: number }, b: { x: number; y: number }, gap: number) => Math.hypot(a.x - b.x, a.y - b.y) >= gap

describe('roomDepth', () => {
  it('is today\'s size up to 21 bots, 10 racks and 4 stands, and returns to it when the extras go', () => {
    expect(roomDepth({ deskRows: 0, racks: 0, stands: 0 })).toBe(CANVAS_H)
    expect(roomDepth({ deskRows: 3, racks: 10, stands: 4 })).toBe(CANVAS_H)
    const grown = roomDepth({ deskRows: 9, racks: 30, stands: 12 })
    expect(grown).toBeGreaterThan(CANVAS_H)
    expect(roomDepth({ deskRows: 3, racks: 10, stands: 4 })).toBe(CANVAS_H)
  })

  it('grows 240 per desk row past three', () => {
    expect(roomDepth({ deskRows: 4, racks: 0, stands: 0 })).toBe(CANVAS_H + 240)
    expect(roomDepth({ deskRows: 9, racks: 0, stands: 0 })).toBe(CANVAS_H + 6 * 240)
  })

  it('keeps the front edge in step and the back where it was', () => {
    expect(frontZ(CANVAS_H)).toBeCloseTo(WORLD_H / 2)
    expect(toWorld(0, 0)[2]).toBeCloseTo(-WORLD_H / 2)
    expect(frontZ(CANVAS_H + 240)).toBeGreaterThan(WORLD_H / 2)
  })
})

describe('a big team', () => {
  for (const count of [0, 21, 22, 60]) {
    it(`gives each of ${count} bots a desk inside the room, none overlapping, and a seat to rest`, () => {
      const groups = groupsOf([count])
      const plan = planDesks(groups)
      const depth = roomDepth({ deskRows: plan.rows, racks: 0, stands: 0 })
      const stations = buildWorkstations(groups, null)
      expect(stations).toHaveLength(count)
      for (const [i, a] of deskBoxes(stations).entries()) {
        expect(inside(a.x, a.y + 40, depth) && a.x + a.w < CANVAS_W - 30 && a.y + 60 < depth - 30).toBe(true)
        for (const b of deskBoxes(stations).slice(i + 1)) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false)
      }
      expect(restSeats(depth).length).toBeGreaterThanOrEqual(count)
      expect(restSeats(depth).every((s) => s.x > DIVIDER_X && s.y < depth - 100)).toBe(true)
    })
  }

  it('seats 25 bots of five departments together, each department on one row', () => {
    const groups = groupsOf([5, 5, 5, 5, 5])
    const stations = buildWorkstations(groups, null)
    for (const group of groups) expect(new Set(stations.filter((w) => group.botIds.includes(w.agentId)).map((w) => w.deskY)).size).toBe(1)
  })

  it('gives each of 60 bots its own resting seat', () => {
    const plan = planDesks(groupsOf([60]))
    const seats = restSeats(roomDepth({ deskRows: plan.rows, racks: 0, stands: 0 }))
    expect(new Set(seats.map((s) => `${s.x},${s.y}`)).size).toBeGreaterThanOrEqual(60)
  })

  it.each([
    [11, 4],
    [30, 12],
  ])('keeps %i racks and %i stands inside the room, clear of desks, lanes and each other', (racks, stands) => {
    const groups = groupsOf([7, 7, 7, 7])
    const plan = planDesks(groups)
    const depth = roomDepth({ deskRows: plan.rows, racks, stands })
    const desks = deskBoxes(buildWorkstations(groups, null))
    const items = [
      ...Array.from({ length: racks }, (_, i) => ({ ...rackPosition(i), r: RACK_WIDTH / 0.018 / 2, kind: 'rack' })),
      ...Array.from({ length: stands }, (_, i) => ({ ...standPosition(i, depth), r: 25, kind: 'stand' })),
    ]
    for (const [i, item] of items.entries()) {
      expect(item.x - item.r > 30 && item.x + item.r < CANVAS_W - 30 && item.y > 30 && item.y + 20 < depth - 30).toBe(true)
      for (const d of desks) {
        const nearX = Math.max(d.x, Math.min(item.x, d.x + d.w))
        const nearY = Math.max(d.y, Math.min(item.y, d.y + d.h))
        expect(Math.hypot(item.x - nearX, item.y - nearY)).toBeGreaterThan(item.r + 10)
      }
      for (const other of items.slice(i + 1)) expect(apart(item, other, item.r + other.r + 10)).toBe(true)
      // The lanes between desk columns run at x = 225 + 165n; a stand keeps clear of them and of the door.
      if (item.kind === 'stand' && item.y > 700) {
        expect(Math.abs((item.x - 225 + 82.5) % 165 - 82.5)).toBeGreaterThan(item.r + 20)
        expect(Math.abs(item.x - 1645)).toBeGreaterThan(200)
      }
    }
  })

  it('has racks past the tenth skip the bookshelf on the west wall', () => {
    for (let i = 0; i < 40; i++) expect(Math.abs(rackPosition(i).y - 1080)).toBeGreaterThan(70)
  })

  it('needs more depth for more stands and rows of stands', () => {
    expect(standDepth(4, 3)).toBe(0)
    expect(standDepth(12, 3)).toBeGreaterThan(standDepth(5, 3))
  })

  it('moves the partition and the walls with the depth', () => {
    const deeper = CANVAS_H + 480
    const bottom = interiorWalls(deeper).find((w) => w.id === 'partition-bottom')!
    expect(bottom.y + bottom.h).toBe(deeper)
    const colliders = buildOfficeColliders([], false, 0, 0, deeper)
    expect(colliders.some((c) => c.kind === 'box' && c.maxZ > frontZ(deeper))).toBe(true)
    expect(colliders.every((c) => c.kind !== 'box' || c.maxZ <= frontZ(deeper) + 0.2)).toBe(true)
  })
})

describe('a resting team', () => {
  it('sits far enough apart that name tags stay readable', () => {
    const seats = restSeats(CANVAS_H).slice(0, 16)
    for (const [i, a] of seats.entries()) {
      for (const b of seats.slice(i + 1)) expect(Math.abs(a.x - b.x) >= 130 || Math.abs(a.y - b.y) >= 60).toBe(true)
    }
  })
})
