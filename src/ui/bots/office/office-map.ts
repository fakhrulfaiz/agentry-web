/** What the minimap draws: one dot per bot and where you stand, in canvas space. */
export interface MapDot {
  id: string
  x: number
  y: number
  color: string
}

export interface MapSnapshot {
  dots: MapDot[]
  you: { x: number; y: number } | null
}

export const EMPTY_MAP: MapSnapshot = { dots: [], you: null }
