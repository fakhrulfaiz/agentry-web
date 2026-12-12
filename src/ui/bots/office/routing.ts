/**
 * Waypoint routing for office bots in canvas space (0..1800), mirroring
 * Hermes desktop (MIT): working agents sit at their desk, idle agents rest
 * on beanbags, and crossing between the work area and rest room goes through
 * the partition doorway. Routes use the north corridor (y=185) and the east
 * aisle (x=1135, between the desk grid and the partition) so walkers do not
 * cut through desks.
 */
import { CEO_DOOR_Y, CEO_OFFICE, DIVIDER_X, DOOR_Y } from './layout'

export interface CanvasPoint {
  x: number
  y: number
}

const NORTH_CORRIDOR_Y = 185
const EAST_AISLE_X = 1135
const DOOR_WEST_X = DIVIDER_X - 45
const DOOR_EAST_X = DIVIDER_X + 65
/** From a desk seat east to the free aisle beside its desk column. */
const DESK_AISLE_DX = 105

function dedupe(points: CanvasPoint[]): CanvasPoint[] {
  return points.filter(
    (p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y,
  )
}

/**
 * Waypoints from `from` to `to` (excluding `from`, including `to`). With
 * `toDesk`, a walk from the rest room comes down the aisle beside the desk
 * column instead of through the desks above it.
 */
export function officeRoute(from: CanvasPoint, to: CanvasPoint, toDesk = false): CanvasPoint[] {
  const fromWest = from.x < DIVIDER_X
  const toWest = to.x < DIVIDER_X
  if (fromWest === toWest) return [to]
  if (fromWest) {
    return dedupe([
      { x: from.x, y: NORTH_CORRIDOR_Y },
      { x: EAST_AISLE_X, y: NORTH_CORRIDOR_Y },
      { x: EAST_AISLE_X, y: DOOR_Y },
      { x: DOOR_WEST_X, y: DOOR_Y },
      { x: DOOR_EAST_X, y: DOOR_Y },
      { x: to.x, y: to.y },
    ])
  }
  return dedupe([
    { x: DOOR_EAST_X, y: DOOR_Y },
    { x: DOOR_WEST_X, y: DOOR_Y },
    { x: EAST_AISLE_X, y: DOOR_Y },
    { x: EAST_AISLE_X, y: NORTH_CORRIDOR_Y },
    ...(toDesk
      ? [
          { x: to.x + DESK_AISLE_DX, y: NORTH_CORRIDOR_Y },
          { x: to.x + DESK_AISLE_DX, y: to.y },
        ]
      : [{ x: to.x, y: NORTH_CORRIDOR_Y }]),
    { x: to.x, y: to.y },
  ])
}

/** How far beside a bot you stop (canvas units): close enough to talk, clear of its seat. */
const BESIDE = 90

const inCeoOffice = (p: CanvasPoint) => p.x < CEO_OFFICE.maxX && p.y > CEO_OFFICE.minY
/** Just outside and just inside the CEO's glass door. */
const CEO_OUTSIDE = { x: CEO_OFFICE.maxX + 80, y: CEO_DOOR_Y }
const CEO_INSIDE = { x: CEO_OFFICE.maxX - 80, y: CEO_DOOR_Y }

/** Your way to a bot: through the doors, ending beside it. */
export function visitRoute(from: CanvasPoint, bot: CanvasPoint): CanvasPoint[] {
  // Stand on the side facing the room's middle, so a wall is never between you.
  const stand = { x: bot.x < DIVIDER_X ? bot.x + BESIDE : bot.x - BESIDE, y: bot.y }
  const leaving = inCeoOffice(from)
  const entering = inCeoOffice(bot)
  if (leaving && entering) return [stand]
  const start = leaving ? CEO_OUTSIDE : from
  const end = entering ? CEO_OUTSIDE : stand
  // North of the glass office and level with it: step clear before heading to or from its door.
  const corner = (p: CanvasPoint) => (p.x < CEO_OUTSIDE.x && p.y < CEO_OFFICE.minY ? [{ x: CEO_OUTSIDE.x, y: CEO_OFFICE.minY - 80 }] : [])
  const door = [{ x: DOOR_WEST_X, y: DOOR_Y }, { x: DOOR_EAST_X, y: DOOR_Y }]
  const crosses = (start.x < DIVIDER_X) !== (end.x < DIVIDER_X)
  return dedupe([
    ...(leaving ? [CEO_INSIDE, CEO_OUTSIDE, ...corner(end)] : []),
    ...(crosses ? (start.x < DIVIDER_X ? door : [...door].reverse()) : []),
    ...(entering ? [...corner(start), CEO_OUTSIDE, CEO_INSIDE, stand] : [end]),
  ])
}
