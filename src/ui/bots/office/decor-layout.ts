/** Where the office's own decoration stands (canvas space), shared with colliders and strolls. */
import { deskRowY } from './desk-plan'
import type { FurniturePlacement } from './layout'

/** Plants and the door pot stand along the front wall, `depth` being the room's depth (canvas units). */
export const decorPlants = (depth: number): FurniturePlacement[] => [
  { id: 'decor-plant-lounge', type: 'plant', x: 1845, y: 240, facingDeg: 0 },
  { id: 'decor-plant-desks-w', type: 'plant', x: 185, y: depth - 70, facingDeg: 0 },
  { id: 'decor-plant-desks-e', type: 'plant', x: 1375, y: depth - 70, facingDeg: 0 },
  { id: 'decor-plant-north', type: 'plant', x: 1380, y: 60, facingDeg: 0 },
  { id: 'decor-pot-door', type: 'whitePot', x: 1545, y: depth - 50, facingDeg: 0 },
]

/** The Kanban wall on the north wall (canvas x of its centre, world size) and where you stand to read it. */
export const BOARD = { x: 830, width: 10.4, height: 3.2 }
export const BOARD_SPOT = { x: 830, y: 150, facing: Math.PI }
/** The Review tray on its little desk, and where you stand at it. */
export const TRAY = { x: 1190, y: 220 }
export const TRAY_SPOT = { x: 1190, y: 290, facing: Math.PI }

/** The showroom: the first four stands in two rows beside the tray, the rest in lines along the front. */
export const NORTH_STANDS = 4
const LINE_STANDS = 7
const LINE_STEP = 150

/** Each front stand stands on the aisle between two desk columns, so the way to it is the desks' own lane. */
const frontX = (col: number) => 297 + col * 165

/** The room depth `stands` stands need, below `deskRows` rows of desks (0 while today's room holds them). */
export function standDepth(stands: number, deskRows: number): number {
  if (stands <= NORTH_STANDS) return 0
  const lines = Math.ceil((stands - NORTH_STANDS) / LINE_STANDS)
  return deskRowY(Math.max(deskRows, 3), Math.max(deskRows, 3) - 1) + 260 + LINE_STEP * (lines - 1)
}

export const standPosition = (index: number, depth: number) => {
  if (index < NORTH_STANDS) return { x: 1280 + (index % 2) * 95, y: 120 + Math.floor(index / 2) * 150 }
  const k = index - NORTH_STANDS
  return { x: frontX(k % LINE_STANDS), y: depth - 110 - LINE_STEP * Math.floor(k / LINE_STANDS) }
}

/** Where you or a bot stands to face stand `index`: south of it, looking north. */
export const standSpot = (index: number, depth: number) => {
  const { x, y } = standPosition(index, depth)
  return { x, y: y + 70, facing: Math.PI }
}
