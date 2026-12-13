/** Where the server room's racks stand (canvas space): two columns along the west wall. */
export const SHOWN_RACKS = 10
export const RACK_WIDTH = 1.1
export const RACK_DEPTH = 0.7

export const rackPosition = (index: number) => ({ x: 70 + (index % 2) * 75, y: 520 + Math.floor(index / 2) * 110 })
