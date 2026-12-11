/**
 * Office layout for the Bots Office MVP.
 * Adapted from Hermes desktop office layout (MIT, github.com/fathah/hermes-desktop,
 * src/renderer/src/screens/Office/office3d/layout.ts) but simplified to one room and
 * rendered with simple primitives (no Hermes assets/models).
 */

export interface DeskSpot {
  id: string
  x: number
  /** World Y (height) is handled by scene; this is the ground-plane Z. */
  z: number
  facing: number
}

export interface RoomRect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

// Room bounds (world units, centered around origin).
export const ROOM: RoomRect = { minX: -9, maxX: 9, minZ: -8, maxZ: 8 }

// Partition splits work area (west/left) and rest area (east/right), with a door gap.
export const DIVIDER_X = 3.5
export const DOOR_Z_MIN = -1
export const DOOR_Z_MAX = 1

// CEO corner office (south-west) — simple zone marker.
export const CEO_OFFICE: RoomRect = { minX: -8.5, maxX: -3.2, minZ: 3.2, maxZ: 7.5 }
export const CEO_DOOR_Z = 5.4

const COLS = 4
const ORIGIN_X = -6.2
const ORIGIN_Z = -5.2
const SPACING_X = 2.2
const SPACING_Z = 2.4

function employeeDesk(index: number): DeskSpot {
  const col = index % COLS
  const row = Math.floor(index / COLS)
  return {
    id: `desk-${index}`,
    x: ORIGIN_X + col * SPACING_X,
    z: ORIGIN_Z + row * SPACING_Z,
    facing: Math.PI, // faces south toward desk/front
  }
}

function ceoDesk(): DeskSpot {
  return { id: 'desk-ceo', x: -5.8, z: 5.6, facing: Math.PI }
}

/** Desk spots for N bots. First bot gets the CEO desk, rest fill the grid; overflow continues rows. */
export function officeDesks(count: number): DeskSpot[] {
  if (count <= 0) return []
  const spots: DeskSpot[] = [ceoDesk()]
  for (let i = 0; spots.length < count; i++) spots.push(employeeDesk(i))
  return spots.slice(0, count)
}

export function deskSeatForIndex(index: number): DeskSpot {
  if (index <= 0) return ceoDesk()
  return employeeDesk(index - 1)
}
