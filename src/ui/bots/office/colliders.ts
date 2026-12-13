/**
 * Static colliders for the office, ported from Hermes desktop (MIT,
 * github.com/fathah/hermes-desktop, office3d/core/collision.ts): perimeter
 * walls with door gaps, the interior partition, CEO glass walls, blocking
 * furniture and desk fronts. Seats (chairs, beanbags) are deliberately
 * absent so people can reach them to sit. Works in world coordinates.
 */
import {
  EXECUTIVE_DECOR,
  GLASS_WALLS,
  DESK_W,
  interiorWalls,
  CANVAS_H,
  frontZ,
  OFFICE_DOOR_W,
  OFFICE_DOOR_X,
  REST_FURNITURE,
  WORLD_H,
  WORLD_W,
  toWorld,
  type Workstation,
} from './layout'
import { standPosition, TRAY } from './decor-layout'
import { STATIONS } from './station-spots'
import { RACK_DEPTH, RACK_WIDTH, rackPosition } from './racks'

const CEO_DESK = { x: 200, y: 170 }

export type StaticCollider =
  | { kind: 'box'; minX: number; maxX: number; minZ: number; maxZ: number }
  | { kind: 'circle'; x: number; z: number; r: number }

/** Personal-space radius of every person (world units). */
export const PERSON_RADIUS = 0.34

function box(minX: number, maxX: number, minZ: number, maxZ: number): StaticCollider {
  return { kind: 'box', minX, maxX, minZ, maxZ }
}

function circle(x: number, z: number, r: number): StaticCollider {
  return { kind: 'circle', x, z, r }
}

/** Canvas-space rect (top-left + size, layout convention) → world box. */
function canvasBox(x: number, y: number, w: number, h: number): StaticCollider {
  const [minX, , minZ] = toWorld(x, y)
  const [maxX, , maxZ] = toWorld(x + w, y + h)
  return box(minX, maxX, minZ, maxZ)
}

/** Canvas-space centre point → world circle (radius in world units). */
function canvasCircle(cx: number, cy: number, r: number): StaticCollider {
  const [x, , z] = toWorld(cx, cy)
  return circle(x, z, r)
}

/** Push `p` (a circle of radius `r`) out of every collider it penetrates. Two passes settle corner cases. */
export function resolveStaticColliders(
  colliders: readonly StaticCollider[],
  p: { x: number; z: number },
  r = PERSON_RADIUS,
): void {
  for (let pass = 0; pass < 2; pass++) {
    let moved = false
    for (const c of colliders) {
      if (c.kind === 'circle') {
        const dx = p.x - c.x
        const dz = p.z - c.z
        const rsum = r + c.r
        const d2 = dx * dx + dz * dz
        if (d2 >= rsum * rsum) continue
        const d = Math.sqrt(d2)
        if (d < 1e-6) {
          p.x = c.x + rsum
        } else {
          p.x = (c.x + (dx / d) * rsum)
          p.z = (c.z + (dz / d) * rsum)
        }
        moved = true
      } else {
        const cx = Math.min(Math.max(p.x, c.minX), c.maxX)
        const cz = Math.min(Math.max(p.z, c.minZ), c.maxZ)
        const dx = p.x - cx
        const dz = p.z - cz
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r) continue
        if (d2 < 1e-8) {
          // Centre inside the box — exit through the nearest face.
          const toMinX = p.x - c.minX
          const toMaxX = c.maxX - p.x
          const toMinZ = p.z - c.minZ
          const toMaxZ = c.maxZ - p.z
          const m = Math.min(toMinX, toMaxX, toMinZ, toMaxZ)
          if (m === toMinX) p.x = c.minX - r
          else if (m === toMaxX) p.x = c.maxX + r
          else if (m === toMinZ) p.z = c.minZ - r
          else p.z = c.maxZ + r
        } else {
          const d = Math.sqrt(d2)
          const push = r - d
          p.x += (dx / d) * push
          p.z += (dz / d) * push
        }
        moved = true
      }
    }
    if (!moved) break
  }
}

// ── Office ─────────────────────────────────────────────────────────────────

const OFFICE_HALF_W = WORLD_W / 2
const OFFICE_HALF_H = WORLD_H / 2
const WALL_PAD = 0.15

/** The perimeter, partition and glass of a room `depth` deep. */
function officeWalls(depth: number): StaticCollider[] {
  const front = frontZ(depth)
  const mid = (front - OFFICE_HALF_H) / 2
  const half = (front + OFFICE_HALF_H) / 2
  return [
    // North / east / west perimeter.
    box(-OFFICE_HALF_W, OFFICE_HALF_W, -OFFICE_HALF_H - WALL_PAD, -OFFICE_HALF_H + WALL_PAD),
    box(OFFICE_HALF_W - WALL_PAD, OFFICE_HALF_W + WALL_PAD, mid - half, mid + half),
    box(-OFFICE_HALF_W - WALL_PAD, -OFFICE_HALF_W + WALL_PAD, mid - half, mid + half),
    // South perimeter, split around the entrance doorway.
    box(-OFFICE_HALF_W, OFFICE_DOOR_X - OFFICE_DOOR_W / 2, front - WALL_PAD, front + WALL_PAD),
    box(OFFICE_DOOR_X + OFFICE_DOOR_W / 2, OFFICE_HALF_W, front - WALL_PAD, front + WALL_PAD),
    // Interior partition + CEO glass walls (door gaps are between segments).
    ...interiorWalls(depth).map((w) => canvasBox(w.x, w.y, w.w, w.h)),
    ...GLASS_WALLS.map((w) => canvasBox(w.x, w.y, w.w, w.h)),
  ]
}

// Blocking furniture. Seats (chairs, beanbags) are deliberately absent.
const OFFICE_FURNITURE: StaticCollider[] = [
  ...REST_FURNITURE.flatMap((f): StaticCollider[] => {
    if (f.type === 'couch') return [canvasBox(f.x, f.y, 100, 40)]
    if (f.type === 'whitePot') return [canvasCircle(f.x + 15, f.y + 15, 0.4)]
    return []
  }),
]

const CEO_FURNITURE: StaticCollider[] = [
  ...EXECUTIVE_DECOR.flatMap((f): StaticCollider[] => {
    if (f.type === 'couch') return [canvasBox(f.x, f.y, 100, 40)]
    if (f.type === 'sofaChair') return [canvasCircle(f.x, f.y, 0.55)]
    if (f.type === 'plant') return [canvasCircle(f.x + 12, f.y + 12, 0.4)]
    if (f.type === 'whitePot') return [canvasCircle(f.x + 15, f.y + 15, 0.4)]
    return []
  }),
  // The executive desk without its chair side (the seat stays reachable).
  canvasBox(CEO_DESK.x - 60, CEO_DESK.y - 20, 120, 52),
]

/**
 * Full office collider set. Desk boxes cover only the desk body away from
 * the seat side so a person's own chair (just north of the desk) stays
 * reachable. The CEO's executive desk is skipped for the same reason.
 */
export function buildOfficeColliders(workstations: Workstation[], hasCeo: boolean, racks = 0, stands = 0, depth = CANVAS_H): StaticCollider[] {
  const list = [...officeWalls(depth), ...OFFICE_FURNITURE]
  if (hasCeo) list.push(...CEO_FURNITURE)
  for (let i = 0; i < stands; i++) {
    const { x, y } = standPosition(i, depth)
    list.push(canvasCircle(x, y, 0.45))
  }
  // The bookshelf station is part of the wall.
  for (const station of STATIONS) if (station.kind !== 'skills') list.push(canvasCircle(station.x, station.y, 0.4))
  list.push(canvasCircle(TRAY.x, TRAY.y, 0.6))
  for (let i = 0; i < racks; i++) {
    const { x, y } = rackPosition(i)
    const [wx, , wz] = toWorld(x, y)
    list.push(box(wx - RACK_WIDTH / 2, wx + RACK_WIDTH / 2, wz - RACK_DEPTH / 2, wz + RACK_DEPTH / 2))
  }
  for (const w of workstations) {
    if (w.isExecutive) continue
    list.push(canvasBox(w.deskX, w.deskY - 18, DESK_W, 19))
  }
  return list
}
