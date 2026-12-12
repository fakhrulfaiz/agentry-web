/** Where the office's own decoration stands (canvas space), shared with colliders and strolls. */
import type { FurniturePlacement } from './layout'

/** The meeting table in the middle of the work area. A third desk row would stand there, so it gives way. */
export const MEETING_TABLE = { x: 620, y: 960, radius: 1.3 }
export const hasMeetingTable = (employees: number) => employees <= 10

export const DECOR_PLANTS: FurniturePlacement[] = [
  { id: 'decor-plant-nw', type: 'plant', x: 50, y: 130, facingDeg: 0 },
  { id: 'decor-plant-ne', type: 'plant', x: 1090, y: 130, facingDeg: 0 },
  { id: 'decor-plant-w', type: 'plant', x: 50, y: 1080, facingDeg: 0 },
  { id: 'decor-plant-aisle', type: 'plant', x: 1100, y: 1080, facingDeg: 0 },
  { id: 'decor-plant-rest', type: 'plant', x: 1730, y: 1360, facingDeg: 0 },
  { id: 'decor-door-west', type: 'whitePot', x: 1120, y: 1720, facingDeg: 0 },
  { id: 'decor-door-east', type: 'whitePot', x: 1330, y: 1720, facingDeg: 0 },
]

/** The showroom: display stands in a row north of the server racks. */
export const SHOWN_STANDS = 4
export const standPosition = (index: number) => ({ x: 700 + index * 115, y: 1250 })
