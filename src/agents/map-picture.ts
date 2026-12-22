/**
 * Where the parts of an agent (`map.ts`) go; `AgentPicture` draws them. Wide: the message, the brain and the reply run down on
 * the left, what the brain uses stands on the right, and the approvals are a box around what they guard. Narrow: one column,
 * the parts branching from the line between brain and reply. Pure.
 */
import type { AgentMap, MapPart } from './map'
import type { Picture, PictureLine, PictureNode } from './picture'

const HIGH = 46
const GAP = 12
const PAD = 12
const HEAD = 34
const PILL = { w: 84, h: 26 }
const NONE = { isMaybe: false, label: '', at: { x: 0, y: 0 } }

export const MESSAGE = '__start__'
export const REPLY = '__end__'

export function mapPicture(map: AgentMap, isNarrow = false): Picture {
  const margin = isNarrow ? 16 : 28
  const left = isNarrow ? 288 : 196
  const partX = isNarrow ? margin + 30 : margin + left + 64
  const partW = isNarrow ? left - 30 : 244
  const plain = { asks: false, isBox: false, then: '' }
  const nodeOf = (part: MapPart, kind: 'brain' | 'part', x: number, y: number, w: number, h = HIGH): PictureNode => ({ ...plain, path: part.id, kind, title: part.title, note: part.note, x, y, w, h, part })
  const pill = (path: string, kind: 'start' | 'end', title: string, y: number): PictureNode => ({ ...plain, path, kind, title, note: '', x: isNarrow ? margin : margin + (left - PILL.w) / 2, y, ...PILL })

  // The parts, one under the other from 0; the box of the approvals stands where the first guarded part would.
  const beside: PictureNode[] = []
  const hooks: PictureNode[] = []
  let y = 0
  const gated = map.gate === null ? [] : map.parts.filter((part) => part.place === 'gated')
  const loose = map.parts.filter((part) => part.place === 'beside' || (part.place === 'gated' && map.gate === null))
  const firstGated = map.parts.findIndex((part) => part.place === 'gated')
  const putLoose = (part: MapPart) => {
    const node = nodeOf(part, 'part', partX, y, partW)
    beside.push(node)
    hooks.push(node)
    y += HIGH + GAP
  }
  loose.filter((part) => gated.length === 0 || map.parts.indexOf(part) < firstGated).forEach(putLoose)
  if (map.gate !== null && gated.length > 0) {
    const box = { ...nodeOf(map.gate, 'part', partX, y, partW, HEAD + gated.length * (HIGH + GAP) - GAP + PAD), isBox: true }
    beside.push(box)
    hooks.push(box)
    gated.forEach((part, i) => beside.push(nodeOf(part, 'part', partX + PAD, y + HEAD + i * (HIGH + GAP), partW - 2 * PAD)))
    y += box.h + GAP
    loose.filter((part) => map.parts.indexOf(part) > firstGated).forEach(putLoose)
  }
  const tall = Math.max(0, y - GAP)

  const before = map.parts.filter((part) => part.place === 'before')
  const step = isNarrow ? 30 : 44
  const above = before.length * (HIGH + GAP) + (before.length > 0 ? step - GAP : 0) + PILL.h + step
  // Wide: the brain faces the middle of its parts. Narrow: the parts follow it.
  const top = isNarrow ? margin : margin + Math.max(0, tall / 2 - above - HIGH / 2)
  const partsY = isNarrow ? top + above + HIGH + 18 : margin + Math.max(0, above + HIGH / 2 - tall / 2)
  for (const node of beside) node.y = Math.round(node.y + partsY)
  const starts = before.map((part, i) => nodeOf(part, 'part', margin, Math.round(top + i * (HIGH + GAP)), left))
  const message = pill(MESSAGE, 'start', 'Message', Math.round(top + above - step - PILL.h))
  const brain = nodeOf(map.brain, 'brain', margin, Math.round(top + above), left)
  const reply = pill(REPLY, 'end', 'Reply', Math.round(isNarrow && tall > 0 ? partsY + tall + 22 : brain.y + HIGH + step))
  brain.then = hooks.map((node) => node.title).join(', ')
  for (const node of starts) node.then = 'Message'
  for (const node of beside) if (node.isBox) node.then = gated.map((part) => part.title).join(', ')

  const x = isNarrow ? margin + 14 : margin + left / 2
  const down = (from: PictureNode, to: PictureNode): PictureLine => ({ ...NONE, kind: 'flow', from: from.path, to: to.path, d: `M${String(x)},${String(from.y + from.h)}L${String(x)},${String(to.y)}`, tip: { x, y: to.y, turn: 0 } })
  const lines: PictureLine[] = [
    ...starts.map((node, i): PictureLine => {
      if (i === starts.length - 1) return down(node, message)
      // Around the starts below it.
      const [y0, y1] = [node.y + HIGH / 2, message.y + PILL.h / 2]
      const out = margin - (isNarrow ? 14 : 24)
      return { ...NONE, kind: 'flow', from: node.path, to: message.path, d: `M${String(margin)},${String(y0)}C${String(out)},${String(y0)} ${String(out)},${String(y1)} ${String(message.x)},${String(y1)}`, tip: { x: message.x, y: y1, turn: 270 } }
    }),
    down(message, brain),
    down(brain, reply),
    ...hooks.map((node): PictureLine => {
      // The box is held at its header, beside its name.
      const to = node.y + (node.isBox ? HEAD / 2 : node.h / 2)
      const from = brain.y + HIGH / 2
      const [x0, x1] = [margin + left, partX]
      const middle = (x0 + x1) / 2
      return { ...NONE, kind: 'link', from: brain.path, to: node.path, tip: null, d: isNarrow ? `M${String(x)},${String(to - 8)}q0,8 8,8L${String(partX)},${String(to)}` : from === to ? `M${String(x0)},${String(from)}L${String(x1)},${String(to)}` : `M${String(x0)},${String(from)}C${String(middle)},${String(from)} ${String(middle)},${String(to)} ${String(x1)},${String(to)}` }
    }),
  ]
  return {
    width: (beside.length > 0 && !isNarrow ? partX + partW : margin + left) + margin,
    height: Math.max(tall === 0 ? 0 : Math.round(partsY + tall), reply.y + PILL.h) + margin,
    nodes: [...starts, message, brain, ...beside, reply],
    lines,
  }
}
