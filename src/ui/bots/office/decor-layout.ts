/** Where the office's own decoration stands (canvas space), shared with colliders and strolls. */
import type { FurniturePlacement } from './layout'

export const DECOR_PLANTS: FurniturePlacement[] = [
  { id: 'decor-plant-lounge', type: 'plant', x: 1845, y: 240, facingDeg: 0 },
  { id: 'decor-plant-desks-w', type: 'plant', x: 185, y: 1150, facingDeg: 0 },
  { id: 'decor-plant-desks-e', type: 'plant', x: 1375, y: 1150, facingDeg: 0 },
  { id: 'decor-plant-north', type: 'plant', x: 1380, y: 60, facingDeg: 0 },
  { id: 'decor-pot-door', type: 'whitePot', x: 1545, y: 1170, facingDeg: 0 },
]

/** The Kanban wall on the north wall (canvas x of its centre, world size) and where you stand to read it. */
export const BOARD = { x: 830, width: 10.4, height: 3.2 }
export const BOARD_SPOT = { x: 830, y: 150, facing: Math.PI }
/** The Review tray on its little desk, and where you stand at it. */
export const TRAY = { x: 1190, y: 220 }
export const TRAY_SPOT = { x: 1190, y: 290, facing: Math.PI }

/** The showroom: display stands in two rows beside the tray. */
export const SHOWN_STANDS = 4
export const standPosition = (index: number) => ({ x: 1280 + (index % 2) * 95, y: 120 + Math.floor(index / 2) * 150 })
