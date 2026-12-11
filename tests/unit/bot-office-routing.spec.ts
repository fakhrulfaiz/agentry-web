import { describe, expect, it } from 'vitest'
import { buildOfficeColliders, resolveStaticColliders } from '@/ui/bots/office/colliders'
import { DIVIDER_X, DOOR_Y, REST_SEATS, buildWorkstations, toWorld } from '@/ui/bots/office/layout'
import { officeRoute } from '@/ui/bots/office/routing'
import { createBotSim, goalKeyFor, stepBotSim } from '@/ui/bots/office/sim'

describe('office routing', () => {
  it('routes desk → rest room through the partition doorway', () => {
    const route = officeRoute({ x: 145, y: 300 }, { x: 1300, y: 400 })
    expect(route[route.length - 1]).toEqual({ x: 1300, y: 400 })
    // Some waypoint crosses the divider at the door height.
    expect(route.some((p) => p.y === DOOR_Y && Math.abs(p.x - DIVIDER_X) < 120)).toBe(true)
    // Crosses via the east aisle, not straight through desks/wall.
    expect(route.some((p) => p.x === 1135)).toBe(true)
  })

  it('routes rest → desk back through the doorway', () => {
    const route = officeRoute({ x: 1560, y: 820 }, { x: 355, y: 300 })
    expect(route[route.length - 1]).toEqual({ x: 355, y: 300 })
    expect(route.some((p) => p.y === DOOR_Y)).toBe(true)
  })

  it('goes direct when both ends are on the same side', () => {
    expect(officeRoute({ x: 1300, y: 400 }, { x: 1560, y: 1240 })).toEqual([{ x: 1560, y: 1240 }])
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
    const stations = buildWorkstations(['bot_1'], null)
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

describe('office colliders', () => {
  const colliders = buildOfficeColliders(buildWorkstations(['bot_1'], null), false)

  it('blocks the south wall but not its doorway gap', () => {
    const blocked = { x: 0, z: 16.2 }
    resolveStaticColliders(colliders, blocked)
    expect(blocked.z).toBeLessThan(16.2)
    const doorway = { x: 6, z: 16.2 }
    resolveStaticColliders(colliders, doorway)
    expect(doorway).toEqual({ x: 6, z: 16.2 })
  })

  it('blocks the partition away from the door, passes at the door', () => {
    const [dx, , dzTop] = toWorld(DIVIDER_X, 400)
    const blocked = { x: dx, z: dzTop }
    resolveStaticColliders(colliders, blocked)
    expect(Math.abs(blocked.x - dx)).toBeGreaterThan(0.3)
    const [, , dzDoor] = toWorld(DIVIDER_X, DOOR_Y)
    const open = { x: dx, z: dzDoor }
    resolveStaticColliders(colliders, open)
    expect(open).toEqual({ x: dx, z: dzDoor })
  })
})
