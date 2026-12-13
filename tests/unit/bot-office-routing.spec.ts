import { describe, expect, it } from 'vitest'
import { buildOfficeColliders, resolveStaticColliders } from '@/ui/bots/office/colliders'
import { BOARD_SPOT, standSpot, TRAY_SPOT } from '@/ui/bots/office/decor-layout'
import { CANVAS_H, DIVIDER_X, DOOR_Y, GLASS_WALLS, buildWorkstations, interiorWalls, restSeats, roomDepth, toWorld, type WallSegment } from '@/ui/bots/office/layout'
import { officeRoute, visitRoute } from '@/ui/bots/office/routing'
import { createBotSim, goalKeyFor, sendOnErrand, settleBotSim, stepBotSim } from '@/ui/bots/office/sim'

const open = (ids: string[]) => [{ id: '', name: 'Bots', botIds: ids }]

const hits = (a: { x: number; y: number }, b: { x: number; y: number }, w: WallSegment) => {
  // Segment against a rectangle, sampled finely.
  for (let t = 0; t <= 1; t += 0.002) {
    const x = a.x + (b.x - a.x) * t
    const y = a.y + (b.y - a.y) * t
    if (x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h) return true
  }
  return false
}

const REST_SEATS = restSeats(CANVAS_H)

describe('office routing', () => {
  const stations = buildWorkstations(open(Array.from({ length: 21 }, (_, i) => `b${i}`)), null)
  const rows = [820, 660, 940, 560, 800, 1040]
  const seats = [
    ...rows.map((y) => stations.find((s) => s.deskY === y)).filter((s) => s !== undefined).map((s) => ({ x: s!.seatX, y: s!.seatY })),
    { x: REST_SEATS[7]!.x, y: REST_SEATS[7]!.y },
    { x: 200, y: 140 },
    BOARD_SPOT,
    TRAY_SPOT,
    ...Array.from({ length: 4 }, (_, i) => standSpot(i, 1220)),
  ]

  it('crosses the partition only at its door and the Agentry glass only at its door, between any two places', () => {
    for (const from of seats) {
      for (const to of seats) {
        const route = officeRoute(from, to)
        expect(route.at(-1)).toEqual(to)
        let at = from
        for (const next of route) {
          for (const wall of interiorWalls(CANVAS_H)) expect(hits(at, next, wall)).toBe(false)
          for (const wall of GLASS_WALLS) expect(hits(at, next, wall)).toBe(false)
          at = next
        }
      }
    }
  })

  it('still uses only the door gaps in a deeper room, with the new rows, stands and seats', () => {
    const groups = Array.from({ length: 6 }, (_, g) => ({ id: `d${g}`, name: `d${g}`, botIds: Array.from({ length: 7 }, (_, i) => `b${g}-${i}`) }))
    const deskRows = buildWorkstations(groups, null)
    const depth = roomDepth({ deskRows: 6, racks: 12, stands: 12 })
    const places = [
      ...[560, 1040, 1280, 1520, 1760].map((y) => deskRows.find((s) => s.deskY === y)).filter((s) => s !== undefined).map((s) => ({ x: s!.seatX, y: s!.seatY })),
      ...Array.from({ length: 12 }, (_, i) => standSpot(i, depth)),
      ...restSeats(depth).filter((_, i) => i % 9 === 0),
      { x: 200, y: 140 },
      BOARD_SPOT,
    ]
    for (const from of places) {
      for (const to of places) {
        let at = from
        for (const next of officeRoute(from, to)) {
          for (const wall of interiorWalls(depth)) expect(hits(at, next, wall)).toBe(false)
          for (const wall of GLASS_WALLS) expect(hits(at, next, wall)).toBe(false)
          at = next
        }
      }
    }
  })

  it('has a bot walk in at the front of a deeper room', () => {
    const sim = createBotSim('a', REST_SEATS[0]!, 'rest', 0, false, 2000)
    expect(sim.y).toBe(1940)
  })

  it('goes direct when both ends are in the same region', () => {
    expect(officeRoute({ x: 1560, y: 600 }, { x: 1700, y: 900 })).toEqual([{ x: 1700, y: 900 }])
  })

  it('goes desk to lounge through the door in the corridor', () => {
    const route = officeRoute({ x: 700, y: 700 }, { x: 1700, y: 900 })
    expect(route.some((p) => p.y === DOOR_Y && p.x > DIVIDER_X)).toBe(true)
    expect(route.some((p) => p.y === DOOR_Y && p.x < DIVIDER_X)).toBe(true)
  })
})

describe('walking to a bot', () => {
  it('ends beside the bot, toward the aisle at a desk and toward the middle in the lounge', () => {
    expect(visitRoute({ x: 830, y: 480 }, { x: 600, y: 700 }).at(-1)).toEqual({ x: 528, y: 700 })
    expect(visitRoute({ x: 830, y: 480 }, { x: 1530, y: 330 }).at(-1)).toEqual({ x: 1600, y: 330 })
    expect(visitRoute({ x: 830, y: 480 }, { x: 1760, y: 330 }).at(-1)).toEqual({ x: 1690, y: 330 })
  })

  it('goes into the Agentry office by its door', () => {
    const route = visitRoute({ x: 900, y: 700 }, { x: 200, y: 140 })
    expect(route.some((p) => p.x === 325 && p.y === 350)).toBe(true)
  })
})

describe('bot sim', () => {
  it('maps status to desk/rest goals (CEO always desk)', () => {
    expect(goalKeyFor('working', false)).toBe('desk')
    expect(goalKeyFor('needs you', false)).toBe('desk')
    expect(goalKeyFor('available', false)).toBe('rest')
    expect(goalKeyFor('paused', false)).toBe('rest')
    expect(goalKeyFor('available', true)).toBe('desk')
  })

  it('walks from a beanbag to a desk seat and settles sitting', () => {
    const stations = buildWorkstations(open(['bot_1']), null)
    const station = stations[0]!
    const rest = REST_SEATS[0]!
    const state = createBotSim('bot_1', { x: rest.x, y: rest.y, facing: rest.facing }, 'rest')
    const deskSeat = { x: station.seatX, y: station.seatY, facing: station.seatFacing }
    for (let i = 0; i < 1500; i++) stepBotSim(state, deskSeat, 'desk', 1 / 60, [])
    expect(state.anim).toBe('sit')
    expect(Math.hypot(state.x - deskSeat.x, state.y - deskSeat.y)).toBeLessThan(12)
    expect(state.path).toHaveLength(0)
  })
})

describe('office life', () => {
  const rest = REST_SEATS[0]!
  const seat = { x: rest.x, y: rest.y, facing: rest.facing }
  const run = (state: ReturnType<typeof createBotSim>, seconds: number, canStroll = false) => {
    for (let i = 0; i < seconds * 60; i++) stepBotSim(state, seat, 'rest', 1 / 60, [], canStroll)
  }

  it('walks in from the entrance and sits down', () => {
    const state = createBotSim('bot_1', seat, 'rest', 1)
    expect(state.y).toBeGreaterThan(1100)
    run(state, 20)
    expect(state.anim).toBe('sit')
    expect(Math.hypot(state.x - seat.x, state.y - seat.y)).toBeLessThan(12)
  })

  it('strolls away while resting and comes back', () => {
    const state = createBotSim('bot_1', seat, 'rest')
    state.nextStroll = 0
    run(state, 1, true)
    expect(state.stroll).not.toBeNull()
    // Spots are at different distances: wait for the walk there and back, with no new stroll.
    for (let i = 0; i < 60 && !(state.stroll === null && state.anim === 'sit'); i++) run(state, 1)
    expect(state.stroll).toBeNull()
    expect(state.anim).toBe('sit')
    expect(Math.hypot(state.x - seat.x, state.y - seat.y)).toBeLessThan(12)
  })
})

describe('errand', () => {
  it('finishes even when the bot’s seat changes on the way, then goes to the new seat', () => {
    const [first, second] = [REST_SEATS[0]!, REST_SEATS[1]!]
    const state = createBotSim('bot_1', first, 'rest')
    sendOnErrand(state, { x: 700, y: 150, facing: Math.PI }, 1)
    stepBotSim(state, second, 'rest', 1 / 60, [])
    expect(state.stroll?.isErrand).toBe(true)
    for (let i = 0; i < 60 * 90 && !(state.stroll === null && state.anim === 'sit'); i++) stepBotSim(state, second, 'rest', 1 / 60, [])
    expect(Math.hypot(state.x - second.x, state.y - second.y)).toBeLessThan(12)
  })
})

describe('office colliders', () => {
  const colliders = buildOfficeColliders(buildWorkstations(open(['bot_1']), null), false)

  it('blocks the south wall but not its doorway gap', () => {
    const blocked = { x: 0, z: 10.9 }
    resolveStaticColliders(colliders, blocked)
    expect(blocked.z).toBeLessThan(10.9)
    const doorway = { x: 12.69, z: 10.98 }
    resolveStaticColliders(colliders, doorway)
    expect(doorway).toEqual({ x: 12.69, z: 10.98 })
  })

  it('blocks the partition away from the door, passes at the door', () => {
    const [dx, , dzTop] = toWorld(DIVIDER_X, 200)
    const blocked = { x: dx, z: dzTop }
    resolveStaticColliders(colliders, blocked)
    expect(Math.abs(blocked.x - dx)).toBeGreaterThan(0.3)
    const [, , dzDoor] = toWorld(DIVIDER_X, DOOR_Y)
    const open = { x: dx, z: dzDoor }
    resolveStaticColliders(colliders, open)
    expect(open).toEqual({ x: dx, z: dzDoor })
  })
})

describe('walks between desk rows', () => {
  it('go up the lane, through no desk', () => {
    const stations = buildWorkstations(open(Array.from({ length: 35 }, (_, i) => `b${i}`)), null)
    const boxes = stations.map((s) => ({ id: s.id, x: s.deskX, y: s.deskY - 18, w: 125, h: 18 }))
    for (const a of stations) {
      for (const b of stations) {
        if (a.deskY === b.deskY) continue
        let at = { x: a.seatX, y: a.seatY }
        for (const next of officeRoute(at, { x: b.seatX, y: b.seatY })) {
          expect(boxes.some((box) => hits(at, next, box))).toBe(false)
          at = next
        }
      }
    }
  })
})

describe('reduced motion', () => {
  it('puts a bot at its seat at once, whatever it was doing', () => {
    const state = createBotSim('a', REST_SEATS[0]!, 'rest', 3, true)
    sendOnErrand(state, BOARD_SPOT, 1, { then: 'drop', cardId: 'c1' })
    settleBotSim(state, REST_SEATS[1]!, 'rest')
    expect(state).toMatchObject({ x: REST_SEATS[1]!.x, y: REST_SEATS[1]!.y, anim: 'sit', wait: 0, stroll: null, isCarrying: true })
  })
})
