/** Deterministic visual identity for a bot in the 3D office (simple shapes, no person models). */

export type BotShape = 'box' | 'capsule' | 'sphere'

export interface BotShapeSpec {
  shape: BotShape
  color: string
  accent: string
}

const SHAPES: BotShape[] = ['box', 'capsule', 'sphere']
const PALETTE = [
  ['#4f8cff', '#cfe0ff'],
  ['#34c759', '#d7f5df'],
  ['#ff9f0a', '#ffe8c2'],
  ['#af52de', '#ead9f7'],
  ['#ff5e7a', '#ffd8df'],
  ['#2ec4c9', '#d2f4f5'],
] as const

function hash(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function botShapeFor(id: string, name: string): BotShapeSpec {
  const h = hash(`${id}:${name}`)
  const [color, accent] = PALETTE[h % PALETTE.length] ?? ['#4f8cff', '#cfe0ff']
  const shape = SHAPES[h % SHAPES.length] ?? 'box'
  return { shape, color, accent }
}
