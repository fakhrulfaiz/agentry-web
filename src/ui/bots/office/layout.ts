/**
 * Office layout in "canvas" space (1880 x 1220), after Hermes desktop (MIT,
 * github.com/fathah/hermes-desktop, src/renderer/src/screens/Office/office3d/layout.ts).
 * Canvas coordinates convert to world units with `toWorld` (SCALE below).
 * North: Agentry's glass office, the Kanban wall, published sites. Front: department
 * desks. East of a low partition: the lounge. `facing` values are in radians.
 */
import { HUES } from '@/ui/brand/palette'
import { DESK_CAPACITY, planDesks, withoutBot, type DeskGroup } from './desk-plan'

export { DESK_CAPACITY }

export type FurnitureType =
  | 'desk'
  | 'executiveDesk'
  | 'chair'
  | 'couch'
  | 'sofaChair'
  | 'beanbag'
  | 'plant'
  | 'whitePot'
  | 'computer'
  | 'pantry'

export interface FurniturePlacement {
  id: string
  type: FurnitureType
  /** Canvas-space placement point; interpreted by each furniture model's origin. */
  x: number
  y: number
  facingDeg: number
  /** Optional tint override; `undefined` uses the type default, `null` keeps the model's own colors. */
  tint?: string | null
}

export interface WallSegment {
  id: string
  x: number
  y: number
  w: number
  h: number
}

export interface Seat {
  x: number
  y: number
  facing: number
}

export interface Workstation {
  id: string
  agentId: string
  deskX: number
  deskY: number
  deskFacingDeg: number
  chairX: number
  chairY: number
  chairFacingDeg: number
  seatX: number
  seatY: number
  seatFacing: number
  /** The Agentry bot's desk: rendered larger, tinted, and flanked with plants. */
  isExecutive?: boolean
}

export const CANVAS_W = 1880
export const CANVAS_H = 1220
export const SCALE = 0.018
export const WORLD_W = CANVAS_W * SCALE
export const WORLD_H = CANVAS_H * SCALE

export const toWorld = (cx: number, cy: number): [number, number, number] => [
  cx * SCALE - CANVAS_W * SCALE * 0.5,
  0,
  cy * SCALE - CANVAS_H * SCALE * 0.5,
]

// Partition between the work area (west) and the lounge (east).
export const DIVIDER_X = 1420
export const DOOR_Y_MIN = 390
export const DOOR_Y_MAX = 510
export const DOOR_Y = (DOOR_Y_MIN + DOOR_Y_MAX) / 2

const WALL_TOP = 30
const WALL_BOTTOM = CANVAS_H
const PARTITION_THICKNESS = 16

export const INTERIOR_WALLS: WallSegment[] = [
  { id: 'partition-top', x: DIVIDER_X - PARTITION_THICKNESS / 2, y: WALL_TOP, w: PARTITION_THICKNESS, h: DOOR_Y_MIN - WALL_TOP },
  { id: 'partition-bottom', x: DIVIDER_X - PARTITION_THICKNESS / 2, y: DOOR_Y_MAX, w: PARTITION_THICKNESS, h: WALL_BOTTOM - DOOR_Y_MAX },
]

const DESK_W = 100
const CHAIR_FOOTPRINT = 24

// The Agentry bot's glass office, top left. Its desk is placed by its centre.
const CEO_DESK_X = 200
const CEO_DESK_Y = 170
const CEO_SEAT_BACK = 30

export const CEO_OFFICE = {
  minX: 30,
  maxX: 400,
  minY: 30,
  maxY: 400,
  /** The door gap in the south glass. */
  doorXMin: 280,
  doorXMax: 370,
}
export const CEO_DOOR_X = (CEO_OFFICE.doorXMin + CEO_OFFICE.doorXMax) / 2

export const GLASS_WALLS: WallSegment[] = [
  { id: 'ceo-glass-south-west', x: CEO_OFFICE.minX, y: CEO_OFFICE.maxY - PARTITION_THICKNESS / 2, w: CEO_OFFICE.doorXMin - CEO_OFFICE.minX, h: PARTITION_THICKNESS },
  { id: 'ceo-glass-south-east', x: CEO_OFFICE.doorXMax, y: CEO_OFFICE.maxY - PARTITION_THICKNESS / 2, w: CEO_OFFICE.maxX - CEO_OFFICE.doorXMax, h: PARTITION_THICKNESS },
  { id: 'ceo-glass-east', x: CEO_OFFICE.maxX - PARTITION_THICKNESS / 2, y: CEO_OFFICE.minY, w: PARTITION_THICKNESS, h: CEO_OFFICE.maxY - CEO_OFFICE.minY },
]

function buildEmployeeWorkstation(agentId: string, index: number, deskX: number, deskY: number): Workstation {
  const seatX = deskX + DESK_W / 2 - 10
  // The desk extends from deskY-31 to deskY+1; the bot sits north of it, facing south.
  const seatY = deskY - 36
  return {
    id: `desk-${index}`,
    agentId,
    deskX,
    deskY,
    deskFacingDeg: 0,
    chairX: seatX - CHAIR_FOOTPRINT / 2,
    chairY: seatY - CHAIR_FOOTPRINT / 2,
    chairFacingDeg: 0,
    seatX,
    seatY,
    seatFacing: 0,
  }
}

function buildCeoWorkstation(agentId: string): Workstation {
  const seatX = CEO_DESK_X
  const seatY = CEO_DESK_Y - CEO_SEAT_BACK
  const seatFacing = Math.atan2(CEO_DESK_X - seatX, CEO_DESK_Y - seatY)
  return {
    id: 'desk-ceo',
    agentId,
    deskX: CEO_DESK_X,
    deskY: CEO_DESK_Y,
    deskFacingDeg: 180,
    chairX: seatX - CHAIR_FOOTPRINT / 2,
    chairY: seatY - CHAIR_FOOTPRINT / 2,
    chairFacingDeg: (seatFacing * 180) / Math.PI,
    seatX,
    seatY,
    seatFacing,
    isExecutive: true,
  }
}

/** One desk per bot in its department's area, up to `DESK_CAPACITY`; the CEO (if any) gets the executive desk. */
export function buildWorkstations(groups: readonly DeskGroup[], ceoId?: string | null): Workstation[] {
  const hasCeo = ceoId != null && groups.some((g) => g.botIds.includes(ceoId))
  const stations = planDesks(withoutBot(groups, ceoId)).desks.map((d, i) => buildEmployeeWorkstation(d.agentId, i, d.deskX, d.deskY))
  if (hasCeo) stations.push(buildCeoWorkstation(ceoId))
  return stations
}

/** The Agentry office's furniture, rendered only when it has a bot: two armchairs facing the desk and plants. */
export const EXECUTIVE_DECOR: FurniturePlacement[] = [
  { id: 'ceo-chair-west', type: 'sofaChair', x: 110, y: 310, facingDeg: 180, tint: '#19398d' },
  { id: 'ceo-chair-east', type: 'sofaChair', x: 230, y: 310, facingDeg: 180, tint: '#19398d' },
  { id: 'ceo-plant-nw', type: 'plant', x: 55, y: 55, facingDeg: 0 },
  { id: 'ceo-plant-ne', type: 'plant', x: 355, y: 55, facingDeg: 0 },
]

// ── Lounge (east of the partition) ─────────────────────────────────────────
export const REST_CENTER_X = 1645
export const REST_CENTER_Y = 600

export const BEANBAG_CENTERS: Array<[number, number]> = [
  [1530, 330],
  [1760, 330],
  [1530, 600],
  [1760, 600],
  [1530, 870],
  [1760, 870],
]

const BEANBAG_TINTS = [HUES.blue, HUES.violet, HUES.teal, HUES.orange, HUES.pink, HUES.green]

function facingToCenter(x: number, y: number): number {
  return Math.atan2(REST_CENTER_X - x, REST_CENTER_Y - y)
}

/** Where agents rest: a beanbag each, then spots on the lounge floor so a big team spreads out. */
const FLOOR_SPOTS: Array<[number, number]> = []
for (let y = 250; y <= 1010; y += 85) {
  for (let x = 1475; x <= 1795; x += 80) {
    const clear = [...BEANBAG_CENTERS, [REST_CENTER_X, REST_CENTER_Y] as [number, number]].every(([bx, by]) => Math.hypot(bx - x, by - y) >= 80)
    if (clear && Math.hypot(x - 1485, y - 450) >= 60) FLOOR_SPOTS.push([x, y])
  }
}

export const REST_SEATS: Seat[] = [...BEANBAG_CENTERS, ...FLOOR_SPOTS].map(([x, y]) => ({ x, y, facing: facingToCenter(x, y) }))

/** All lounge furniture: a beanbag per seat plus couch and pantry. */
export const REST_FURNITURE: FurniturePlacement[] = [
  ...BEANBAG_CENTERS.map(([x, y], i) => ({
    id: `beanbag-${i}`,
    type: 'beanbag' as const,
    x,
    y,
    facingDeg: (facingToCenter(x, y) * 180) / Math.PI,
    tint: BEANBAG_TINTS[i % BEANBAG_TINTS.length],
  })),
  { id: 'rest-couch', type: 'couch', x: 1460, y: 1100, facingDeg: 0 },
  { id: 'rest-pantry', type: 'pantry', x: 1800, y: 1180, facingDeg: 30 },
]

// ── Entrance in the south wall, in the lounge ──────────────────────────────
export const OFFICE_DOOR_X = 1645 * SCALE - WORLD_W / 2
export const OFFICE_DOOR_W = 2.4

/** What the room is made of in one theme: surfaces, trim, furniture and the light. */
export interface WorldPalette {
  floor: string
  wallNS: string
  wallEW: string
  /** The deep-blue band along the walls. */
  skirt: string
  /** Dark metal: frames, racks, stands. */
  frame: string
  desk: string
  /** The page's own colour, behind and around the room. */
  bg: string
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  ambient: number
  directional: number
  envIntensity: number
  keyColor: string
  /** Lamps and screens glow brighter at night. */
  glow: number
}

export const LIGHT_PALETTE: WorldPalette = {
  floor: '#e6ebf5',
  wallNS: '#f6f8fd',
  wallEW: '#eceff8',
  skirt: '#19398d',
  frame: '#26304a',
  desk: '#f4f6fb',
  bg: '#f3f5fb',
  hemiSky: '#ffffff',
  hemiGround: '#c9d1e6',
  hemiIntensity: 0.6,
  ambient: 0.3,
  directional: 1.8,
  envIntensity: 0.75,
  keyColor: '#fff6e8',
  glow: 1,
}

export const DARK_PALETTE: WorldPalette = {
  floor: '#202840',
  wallNS: '#2c3654',
  wallEW: '#313c5e',
  skirt: '#19398d',
  frame: '#aab6d8',
  desk: '#8fa0cc',
  bg: '#12172a',
  hemiSky: '#9fb4ff',
  hemiGround: '#2a3150',
  hemiIntensity: 0.6,
  ambient: 0.5,
  directional: 1.0,
  envIntensity: 0.45,
  keyColor: '#c9d6ff',
  glow: 1.8,
}
