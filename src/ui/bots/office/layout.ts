/**
 * Office layout in "canvas" space (1880 x 1220), after Hermes desktop (MIT,
 * github.com/fathah/hermes-desktop, src/renderer/src/screens/Office/office3d/layout.ts).
 * Canvas coordinates convert to world units with `toWorld` (SCALE below).
 * North: Agentry's glass office, the Kanban wall, published sites. Front: department
 * desks. East of a low partition: the lounge. `facing` values are in radians.
 */
import { HUES } from '@/ui/brand/palette'
import { standDepth } from './decor-layout'
import { deskDepth, deskGroups, planDesks, withoutBot, type DeskGroup } from './desk-plan'
import { rackDepth } from './racks'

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

/** The origin stays where the base room puts it; a deeper room only moves its front edge. */
export const toWorld = (cx: number, cy: number): [number, number, number] => [
  cx * SCALE - CANVAS_W * SCALE * 0.5,
  0,
  cy * SCALE - CANVAS_H * SCALE * 0.5,
]

/**
 * How deep the room is, in canvas units, for what it must hold: never less than `CANVAS_H`. Adding desk
 * rows, racks or stands moves the front edge out; the back wall and every coordinate stay put.
 */
export function roomDepth(need: { deskRows: number; racks: number; stands: number }): number {
  return Math.max(CANVAS_H, deskDepth(need.deskRows), rackDepth(need.racks), standDepth(need.stands, need.deskRows))
}

/** The depth of the room for a team, its departments, and how many servers and sites it holds. */
export function teamRoomDepth(
  bots: readonly { id: string; departmentId?: string | null; isCeo?: boolean }[],
  departments: readonly { id: string; name: string; position: number }[],
  racks: number,
  stands: number,
): number {
  const ceoId = bots.find((b) => b.isCeo)?.id ?? null
  const { rows } = planDesks(withoutBot(deskGroups(bots.map((b) => ({ id: b.id, departmentId: b.departmentId ?? null })), departments), ceoId))
  return roomDepth({ deskRows: rows, racks, stands })
}

/** World z of the front edge of a room `depth` deep, and of its middle. */
export const frontZ = (depth: number) => depth * SCALE - WORLD_H / 2
export const middleZ = (depth: number) => (frontZ(depth) - WORLD_H / 2) / 2

// Partition between the work area (west) and the lounge (east).
export const DIVIDER_X = 1420
export const DOOR_Y_MIN = 390
export const DOOR_Y_MAX = 510
export const DOOR_Y = (DOOR_Y_MIN + DOOR_Y_MAX) / 2

const WALL_TOP = 30
const PARTITION_THICKNESS = 16

/** The partition between the work area and the lounge, down to the front wall of a room `depth` deep. */
export const interiorWalls = (depth: number): WallSegment[] => [
  { id: 'partition-top', x: DIVIDER_X - PARTITION_THICKNESS / 2, y: WALL_TOP, w: PARTITION_THICKNESS, h: DOOR_Y_MIN - WALL_TOP },
  { id: 'partition-bottom', x: DIVIDER_X - PARTITION_THICKNESS / 2, y: DOOR_Y_MAX, w: PARTITION_THICKNESS, h: depth - DOOR_Y_MAX },
]

export const DESK_W = 125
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
  // The desk extends from deskY-39 to deskY+1; the bot sits north of it, facing south.
  const seatY = deskY - 44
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

/** One desk per bot in its department's area; the CEO (if any) gets the executive desk. */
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

/** The couch's footprint, with room around it: no seat on the floor stands in it. */
const COUCH_BOX = { minX: 1440, maxX: 1600, minY: 1050, maxY: 1210 }

/**
 * Where agents rest in a room `depth` deep: a beanbag each, then floor spots far enough apart that name tags stay
 * readable, down the whole lounge, and only then the gaps between them.
 */
export function restSeats(depth: number): Seat[] {
  const seats: Array<[number, number]> = [...BEANBAG_CENTERS]
  const free = (x: number, y: number) =>
    Math.hypot(x - 1485, y - DOOR_Y) >= 60 && !(x >= COUCH_BOX.minX && x <= COUCH_BOX.maxX && y >= COUCH_BOX.minY && y <= COUCH_BOX.maxY)
  const front = depth - 210
  for (let y = 250; y <= front; y += 15) {
    for (const x of [1475, 1645, 1800]) {
      if (free(x, y) && seats.every(([sx, sy]) => Math.hypot(sx - x, sy - y) >= 85 && (Math.abs(sx - x) >= 130 || Math.abs(sy - y) >= 60))) seats.push([x, y])
    }
  }
  for (let y = 250; y <= front; y += 15) {
    for (let x = 1475; x <= 1800; x += 25) {
      if (free(x, y) && seats.every(([sx, sy]) => Math.hypot(sx - x, sy - y) >= 70)) seats.push([x, y])
    }
  }
  return seats.map(([x, y]) => ({ x, y, facing: facingToCenter(x, y) }))
}

/** All lounge furniture: a beanbag per seat plus a couch. */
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
  /** How much of a wall's own colour shows regardless of the light, so walls stay as bright as the palette says. */
  wallLift: number
  /** Lamps and screens glow brighter at night. */
  glow: number
}

export const LIGHT_PALETTE: WorldPalette = {
  floor: '#edf1fa',
  wallNS: '#f6f8fd',
  wallEW: '#eceff8',
  skirt: '#19398d',
  frame: '#26304a',
  desk: '#f4f6fb',
  bg: '#f3f5fb',
  hemiSky: '#ffffff',
  hemiGround: '#dfe5f5',
  hemiIntensity: 0.5,
  ambient: 1.0,
  directional: 1.5,
  envIntensity: 0.45,
  keyColor: '#f0f4ff',
  wallLift: 0.6,
  glow: 1,
}

export const DARK_PALETTE: WorldPalette = {
  floor: '#2b3350',
  wallNS: '#363f66',
  wallEW: '#3a4368',
  skirt: '#19398d',
  frame: '#aab6d8',
  desk: '#8fa0cc',
  bg: '#12172a',
  hemiSky: '#ffffff',
  hemiGround: '#aaaaaa',
  hemiIntensity: 1.0,
  ambient: 1.8,
  directional: 1.6,
  envIntensity: 0.6,
  keyColor: '#ffffff',
  wallLift: 0.55,
  glow: 1.8,
}
