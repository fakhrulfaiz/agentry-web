/**
 * Waypoint routing for office bots in canvas space. Four regions: Agentry's glass office,
 * the lounge (east of the partition), the desks (south) and the north strip. Anything that
 * changes region goes out through its door onto the corridor (y 450) and in through the
 * other's, so nobody crosses glass, the partition or a desk row.
 */
import { DESK_CELL, DESK_GRID_X } from './desk-plan'
import { CEO_DOOR_X, CEO_OFFICE, DIVIDER_X, DOOR_Y } from './layout'

export interface CanvasPoint {
  x: number
  y: number
}

export const CORRIDOR_Y = DOOR_Y
const DESK_SIDE = 72

type Region = 'ceo' | 'lounge' | 'desks' | 'north'

function regionOf(p: CanvasPoint): Region {
  if (p.x < CEO_OFFICE.maxX && p.y < CEO_OFFICE.maxY) return 'ceo'
  if (p.x > DIVIDER_X) return 'lounge'
  if (p.y > 500) return 'desks'
  return 'north'
}

/** From a point to the corridor, by the way out of its region. */
function exit(region: Region, p: CanvasPoint): CanvasPoint[] {
  switch (region) {
    case 'ceo':
      return [...(p.y < 250 ? [{ x: CEO_DOOR_X, y: p.y }] : []), { x: CEO_DOOR_X, y: 350 }, { x: CEO_DOOR_X, y: CORRIDOR_Y }]
    case 'lounge':
      return [{ x: 1485, y: CORRIDOR_Y }, { x: 1375, y: CORRIDOR_Y }]
    case 'desks': {
      const lane = Math.max(60, p.x - DESK_SIDE)
      return [{ x: lane, y: p.y }, { x: lane, y: CORRIDOR_Y }]
    }
    case 'north':
      return [{ x: p.x, y: CORRIDOR_Y }]
  }
}

function dedupe(points: CanvasPoint[]): CanvasPoint[] {
  return points.filter((p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y)
}

/** The lane left of the desk cell at `x`. */
const laneAt = (x: number) => DESK_GRID_X + Math.max(0, Math.floor((x - DESK_GRID_X) / DESK_CELL)) * DESK_CELL
/** Two points closer than this, front to back, are in the same desk row. */
const SAME_ROW = 60

/** Waypoints from `from` to `to` (excluding `from`, including `to`). */
export function officeRoute(from: CanvasPoint, to: CanvasPoint): CanvasPoint[] {
  const a = regionOf(from)
  const b = regionOf(to)
  if (a === 'desks' && b === 'desks' && Math.abs(from.y - to.y) > SAME_ROW) {
    // Up or down the lane, not through the desks between the rows.
    const lane = laneAt(from.x)
    return dedupe([{ x: lane, y: from.y }, { x: lane, y: to.y }, to])
  }
  if (a === b) return [to]
  return dedupe([...exit(a, from), ...exit(b, to).reverse(), to])
}

/** Your way to a bot: ending beside it, on the side facing the aisle (desks) or the lounge's middle. */
export function visitRoute(from: CanvasPoint, bot: CanvasPoint): CanvasPoint[] {
  const stand = bot.x > DIVIDER_X ? { x: bot.x + (bot.x < 1645 ? 70 : -70), y: bot.y } : { x: bot.x - DESK_SIDE, y: bot.y }
  return officeRoute(from, stand)
}
