/**
 * Waypoint routing for office bots in canvas space (0..1800), mirroring
 * Hermes desktop (MIT): working agents sit at their desk, idle agents rest
 * on beanbags, and crossing between the work area and rest room goes through
 * the partition doorway. Routes use the north corridor (y=185) and the east
 * aisle (x=1135, between the desk grid and the partition) so walkers do not
 * cut through desks.
 */
import { DIVIDER_X, DOOR_Y } from './layout'

export interface CanvasPoint {
  x: number
  y: number
}

const NORTH_CORRIDOR_Y = 185
const EAST_AISLE_X = 1135
const DOOR_WEST_X = DIVIDER_X - 45
const DOOR_EAST_X = DIVIDER_X + 65

function dedupe(points: CanvasPoint[]): CanvasPoint[] {
  return points.filter(
    (p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y,
  )
}

/** Waypoints from `from` to `to` (excluding `from`, including `to`). */
export function officeRoute(from: CanvasPoint, to: CanvasPoint): CanvasPoint[] {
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
    { x: to.x, y: NORTH_CORRIDOR_Y },
    { x: to.x, y: to.y },
  ])
}
