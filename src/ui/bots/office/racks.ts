/** Where the server room's racks stand (canvas space): two columns along the west wall, as many rows as it takes. */
export const RACK_WIDTH = 1.1
export const RACK_DEPTH = 0.7

/** The bookshelf (Skills) stands at y 1080 on the same wall; racks past the tenth start below it. */
const SHELF_SKIP = 150
const SHELF_ROW = 5

export const rackPosition = (index: number) => {
  const row = Math.floor(index / 2)
  return { x: 70 + (index % 2) * 75, y: 520 + row * 110 + (row >= SHELF_ROW ? SHELF_SKIP : 0) }
}

/** The room depth `count` racks need (0 while today's room holds them). */
export const rackDepth = (count: number) => (count <= 10 ? 0 : rackPosition(count - 1).y + 200)
