/** Where the server room's racks stand (canvas space): two rows along the south of the work area. */
export const SHOWN_RACKS = 10
export const RACK_WIDTH = 1.1
export const RACK_DEPTH = 0.7

export const rackPosition = (index: number) => ({ x: 680 + (index % 5) * 105, y: 1620 - Math.floor(index / 5) * 170 })
