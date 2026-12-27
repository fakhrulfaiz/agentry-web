/**
 * Where the nodes and lines of a graph or a crew go (`AgentPicture` draws them). A graph runs top to bottom: ranks, then the
 * order in a rank with few crossings, then places near the neighbours; a graph inside a node is laid out in its box. A crew
 * has its members on the left and their tasks in order on the right. Pure: text widths are estimated, the drawing cuts what
 * is longer. The layout follows Agent dock's own page (MIT, same author).
 */
import type { MapPart } from './map'
import type { InsideCrew, InsideGraph, InsideMember, InsideNode, InsideTask } from './external'

export interface PictureNode {
  /** Names the node in the whole picture: `outer:inner` inside another; `member-0`, `task-0` in a crew; a part's id in an agent's own picture. */
  path: string
  kind: 'start' | 'end' | 'function' | 'tools' | 'graph' | 'chain' | 'step' | 'member' | 'task' | 'brain' | 'part'
  title: string
  /** A short second line; empty for none. */
  note: string
  x: number
  y: number
  w: number
  h: number
  /** It holds other nodes: only its header is drawn over them. */
  isBox: boolean
  asks: boolean
  /** Where it leads, in words, for a screen reader. */
  then: string
  node?: InsideNode
  member?: InsideMember
  task?: InsideTask
  /** Of an agent's own picture (`map-picture.ts`). */
  part?: MapPart
}

export interface PictureLine {
  /** `flow`: what runs next. `context`: a result handed to a later task. `link`: whose task it is, without an arrow. */
  kind: 'flow' | 'context' | 'link'
  from: string
  to: string
  d: string
  tip: { x: number; y: number; turn: 0 | 90 | 180 | 270 } | null
  isMaybe: boolean
  label: string
  at: { x: number; y: number }
}

export interface Picture {
  width: number
  height: number
  /** What to show first when it is wider than its room; without it, the left edge. */
  startX?: number
  /** In reading order: from the start on, a box before what is in it. */
  nodes: PictureNode[]
  lines: PictureLine[]
}

const RANK = 52
const GAP = 28
const HEIGHT = 46
const PAD = 16
const HEAD = 34
const MARGIN = 24
const MAX_WIDTH = 260
/** Past this many crossing checks a turn the order is left as it is: a huge graph must not stop the page. */
const MAX_CHECKS = 2_000_000

/** A line's words are cut, so those of one choice do not run into each other. */
const short = (label: string): string => (label.length > 24 ? `${label.slice(0, 23)}…` : label)

const most = (list: readonly number[], start = 0): number => list.reduce((a, b) => Math.max(a, b), start)
const mean = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0) / list.length

/** About how wide a text is at 13px. */
export function textWidth(text: string): number {
  let width = 0
  for (const char of text) width += /[\u1100-\uffff]|[\u{10000}-\u{10ffff}]/u.test(char) ? 13.5 : /[mwMW@%]/u.test(char) ? 11 : /[A-Z_]/u.test(char) ? 8.6 : /[iljtfr.,:;'|!() ]/u.test(char) ? 4.6 : 7.4
  return width
}

type Point = [number, number]

interface Spot { w: number; h: number; x: number; y: number; i: number; tall: number; up: Spot[]; down: Spot[] }
interface Place extends Spot { node: InsideNode; note: string; inner?: Plan }
interface Way { from: string; to: string; label: string; isMaybe: boolean; isBack: boolean }
interface Drawn { way: Way; points: Point[]; at: Point; isLoop: boolean }
interface Plan { places: Place[]; drawn: Drawn[]; left: number; width: number; height: number }

const KINDS = new Set(['start', 'end', 'function', 'tools', 'graph', 'chain', 'step'])
const kindOf = (node: InsideNode): PictureNode['kind'] => (KINDS.has(node.kind) ? node.kind as PictureNode['kind'] : 'step')
const titleOf = (node: InsideNode): string => (node.kind === 'start' ? 'Start' : node.kind === 'end' ? 'End' : node.id)

function noteOf(node: InsideNode): string {
  if (node.asks === true) return 'Asks a question'
  if (node.kind === 'tools') return node.tools?.map((tool) => tool.name).join(', ') || 'No tools'
  if (node.file !== undefined) return node.line === undefined ? node.file : `${node.file}:${String(node.line)}`
  return node.from ?? ''
}

function placeOf(node: InsideNode, w: number, h: number, note = '', inner?: Plan): Place {
  return { node, note, w, h, x: 0, y: 0, i: 0, tall: h, up: [], down: [], ...(inner === undefined ? {} : { inner }) }
}

function sized(node: InsideNode): Place {
  if (node.kind === 'start' || node.kind === 'end') return placeOf(node, 60, 26)
  if (node.graph !== undefined && node.graph.nodes.length > 0) {
    const inner = plan(node.graph)
    return placeOf(node, Math.max(inner.width + 2 * PAD, Math.min(MAX_WIDTH, textWidth(node.id) + 70)), inner.height + HEAD + 2 * PAD, '', inner)
  }
  const note = noteOf(node)
  return placeOf(node, Math.round(Math.min(MAX_WIDTH, Math.max(textWidth(node.id), Math.min(textWidth(note) * 0.93, 180), 74) + 58)), HEIGHT, note)
}

function plan(graph: InsideGraph): Plan {
  const places = new Map(graph.nodes.map((node) => [node.id, sized(node)]))
  const ways = new Map<string, Way>()
  for (const edge of graph.edges) {
    if (!places.has(edge.from) || !places.has(edge.to)) continue
    const key = JSON.stringify([edge.from, edge.to])
    const known = ways.get(key)
    if (known !== undefined) known.label = [known.label, edge.label].filter((label) => label !== '').join(', ')
    else ways.set(key, { from: edge.from, to: edge.to, label: edge.label, isMaybe: edge.conditional, isBack: false })
  }
  const all = [...ways.values()]
  const out = new Map<string, Way[]>([...places.keys()].map((id) => [id, []]))
  for (const way of all) if (way.from !== way.to) out.get(way.from)!.push(way)

  // A line back to a node we are still coming from closes a loop: it is laid out the other way round.
  const seen = new Set<string>()
  const open = new Set<string>()
  const order: string[] = []
  const visit = (id: string): void => {
    seen.add(id)
    open.add(id)
    for (const way of out.get(id)!) {
      if (open.has(way.to)) way.isBack = true
      else if (!seen.has(way.to)) visit(way.to)
    }
    open.delete(id)
    order.unshift(id)
  }
  // From the start first, so a loop's way back is the line that goes back.
  for (const node of [...graph.nodes].sort((a, b) => Number(b.kind === 'start') - Number(a.kind === 'start'))) if (!seen.has(node.id)) visit(node.id)

  const down = all.filter((way) => way.from !== way.to).map((way) => ({ way, a: way.isBack ? way.to : way.from, b: way.isBack ? way.from : way.to, via: [] as Spot[], x0: 0, x1: 0 }))
  const rank = new Map(order.map((id) => [id, 0]))
  for (let turn = 0; turn < order.length; turn += 1) {
    let changed = false
    for (const { a, b } of down) {
      if (rank.get(b)! <= rank.get(a)!) { rank.set(b, rank.get(a)! + 1); changed = true }
    }
    if (!changed) break
  }
  const last = most([...rank.values()])
  for (const node of graph.nodes) if (node.kind === 'end') rank.set(node.id, last)

  // A long line gets a place in every rank it crosses.
  let ranks: Spot[][] = Array.from({ length: last + 1 }, () => [])
  for (const id of order) ranks[rank.get(id)!]!.push(places.get(id)!)
  for (const line of down) {
    line.via.push(places.get(line.a)!)
    for (let r = rank.get(line.a)! + 1; r < rank.get(line.b)!; r += 1) {
      const bend: Spot = { w: 12, h: 0, x: 0, y: 0, i: 0, tall: 0, up: [], down: [] }
      ranks[r]!.push(bend)
      line.via.push(bend)
    }
    line.via.push(places.get(line.b)!)
    for (let i = 1; i < line.via.length; i += 1) { line.via[i - 1]!.down.push(line.via[i]!); line.via[i]!.up.push(line.via[i - 1]!) }
  }
  ranks = untangle(ranks)
  spread(ranks)

  let y = 0
  for (const row of ranks) {
    const tall = most(row.map((spot) => spot.h))
    for (const spot of row) { spot.y = y + tall / 2; spot.tall = tall }
    y += tall + RANK
  }

  // Lines leave and arrive side by side, in the order of where they go.
  for (const place of places.values()) {
    for (const side of ['down', 'up'] as const) {
      const ends = down.filter((line) => (side === 'down' ? line.via[0] : line.via.at(-1)) === place)
        .map((line) => ({ line, x: (side === 'down' ? line.via[1]! : line.via.at(-2)!).x }))
        .sort((one, two) => one.x - two.x || Number(one.line.way.isBack) - Number(two.line.way.isBack))
      const step = Math.min(24, (place.w - 24) / Math.max(1, ends.length))
      ends.forEach((end, i) => { end.line[side === 'down' ? 'x0' : 'x1'] = place.x + (i - (ends.length - 1) / 2) * step })
    }
  }
  const drawn = down.map(({ way, via, x0, x1 }): Drawn => {
    const points: Point[] = [[x0, via[0]!.y + via[0]!.h / 2]]
    for (const bend of via.slice(1, -1)) points.push([bend.x, bend.y - bend.tall / 2], [bend.x, bend.y + bend.tall / 2])
    points.push([x1, via.at(-1)!.y - via.at(-1)!.h / 2])
    if (way.isBack) points.reverse()
    // Nearer to where it goes, so the labels of one choice stand apart.
    const [from, to] = [points[0]!, points[1]!]
    return { way, points, at: [from[0] + (to[0] - from[0]) * 0.6, from[1] + (to[1] - from[1]) * 0.55], isLoop: false }
  })
  for (const way of all) {
    if (way.from !== way.to) continue
    const place = places.get(way.from)!
    drawn.push({ way, points: [[place.x + place.w / 2, place.y]], at: [place.x + place.w / 2 + 34, place.y - 16], isLoop: true })
  }
  const spots = ranks.flat()
  let left = -most(spots.map((spot) => spot.w / 2 - spot.x), -Infinity)
  let right = most(spots.map((spot) => spot.x + spot.w / 2), -Infinity)
  for (const { way, at, isLoop } of drawn) {
    const half = way.label === '' ? 0 : textWidth(short(way.label)) / 2 + 6
    left = Math.min(left, at[0] - half)
    right = Math.max(right, at[0] + half, isLoop ? at[0] : -Infinity)
  }
  return { places: spots.filter((spot): spot is Place => 'node' in spot), drawn, left, width: right - left, height: y - RANK }
}

/** The order in each rank with the fewest crossings a few turns find. */
function untangle(ranks: Spot[][]): Spot[][] {
  const number = (rows: Spot[][]): void => { for (const row of rows) row.forEach((spot, i) => { spot.i = i }) }
  number(ranks)
  const checks = ranks.reduce((sum, row) => sum + row.reduce((n, spot) => n + spot.down.length, 0) ** 2, 0)
  if (checks > MAX_CHECKS) return ranks
  const crossings = (): number => {
    let count = 0
    for (const row of ranks) {
      const lines = row.flatMap((spot) => spot.down.map((next) => [spot.i, next.i] as const))
      for (let i = 0; i < lines.length; i += 1) for (let j = i + 1; j < lines.length; j += 1) if ((lines[i]![0] - lines[j]![0]) * (lines[i]![1] - lines[j]![1]) < 0) count += 1
    }
    return count
  }
  let best = { count: crossings(), rows: ranks.map((row) => [...row]) }
  for (let turn = 0; turn < 12 && best.count > 0; turn += 1) {
    const side = turn % 2 === 0 ? 'up' : 'down'
    for (const row of side === 'up' ? ranks : [...ranks].reverse()) {
      const wish = new Map(row.map((spot) => [spot, spot[side].length > 0 ? mean(spot[side].map((next) => next.i)) : spot.i]))
      row.sort((one, two) => wish.get(one)! - wish.get(two)!)
      row.forEach((spot, i) => { spot.i = i })
    }
    const count = crossings()
    if (count < best.count) best = { count, rows: ranks.map((row) => [...row]) }
  }
  number(best.rows)
  return best.rows
}

/** Each node goes to the middle of its neighbours; two packings, from the left and from the right, share the room. */
function spread(ranks: Spot[][]): void {
  for (const row of ranks) {
    let x = 0
    for (const spot of row) { spot.x = x + spot.w / 2; x += spot.w + GAP }
    for (const spot of row) spot.x -= (x - GAP) / 2
  }
  for (let turn = 0; turn < 24; turn += 1) {
    for (const row of turn % 2 === 1 ? [...ranks].reverse() : ranks) {
      const wish = row.map((spot) => {
        const near = turn > 16 ? [...spot.up, ...spot.down] : turn % 2 === 1 ? spot.down : spot.up
        return near.length > 0 ? mean(near.map((next) => next.x)) : spot.x
      })
      const room = (i: number): number => (row[i - 1]!.w + row[i]!.w) / 2 + GAP
      const left = [...wish]
      const right = [...wish]
      for (let i = 1; i < row.length; i += 1) left[i] = Math.max(left[i]!, left[i - 1]! + room(i))
      for (let i = row.length - 2; i >= 0; i -= 1) right[i] = Math.min(right[i]!, right[i + 1]! - room(i + 1))
      row.forEach((spot, i) => { spot.x = (left[i]! + right[i]!) / 2 })
    }
  }
}

const round = (value: number): number => Math.round(value * 10) / 10

function curve(points: readonly Point[]): string {
  let d = `M${String(round(points[0]![0]))},${String(round(points[0]![1]))}`
  for (let i = 1; i < points.length; i += 1) {
    const [x0, y0, x1, y1] = [...points[i - 1]!, ...points[i]!].map(round) as [number, number, number, number]
    const middle = round((y0 + y1) / 2)
    d += x0 === x1 ? `L${String(x1)},${String(y1)}` : `C${String(x0)},${String(middle)} ${String(x1)},${String(middle)} ${String(x1)},${String(y1)}`
  }
  return d
}

export function graphPicture(graph: InsideGraph): Picture {
  const top = plan(graph)
  const nodes: PictureNode[] = []
  const lines: PictureLine[] = []
  const put = (part: Plan, dx: number, dy: number, above: string): void => {
    for (const { way, points, at, isLoop } of part.drawn) {
      const moved = points.map(([x, y]): Point => [x + dx, y + dy])
      const [x, y] = moved.at(-1)!
      lines.push({
        kind: 'flow', from: above + way.from, to: above + way.to, isMaybe: way.isMaybe, label: short(way.label), at: { x: at[0] + dx, y: at[1] + dy },
        d: isLoop ? `M${String(round(x))},${String(round(y - 9))}c28,-12 28,30 4,18` : curve(moved),
        tip: isLoop ? { x, y: y + 9, turn: 90 } : { x, y, turn: way.isBack ? 180 : 0 },
      })
    }
    for (const place of part.places) {
      const { node } = place
      const path = above + node.id
      const next = part.drawn.filter(({ way }) => way.from === node.id).map(({ way }) => {
        const target = part.places.find((other) => other.node.id === way.to)
        return `${target === undefined ? way.to : titleOf(target.node)}${way.label === '' ? '' : ` (${way.label})`}`
      })
      const [x, y] = [place.x + dx - place.w / 2, place.y + dy - place.h / 2]
      nodes.push({ path, kind: kindOf(node), title: titleOf(node), note: place.note, x, y, w: place.w, h: place.h, isBox: place.inner !== undefined, asks: node.asks === true, then: next.join(', '), node })
      if (place.inner !== undefined) put(place.inner, x + (place.w - place.inner.width) / 2 - place.inner.left, y + HEAD + PAD, `${path}:`)
    }
  }
  put(top, MARGIN - top.left, MARGIN, '')
  const first = nodes.find((node) => node.kind === 'start')
  return { width: Math.ceil(top.width + 2 * MARGIN), height: Math.ceil(top.height + 2 * MARGIN), nodes, lines, ...(first === undefined ? {} : { startX: first.x + first.w / 2 }) }
}

/** What a task is called: its name, else the start of what it says to do. */
export const taskTitle = (task: InsideTask, index: number): string => `${String(index + 1)}. ${task.name || task.description.trim().split('\n')[0]!.slice(0, 120)}`

export function crewPicture(crew: InsideCrew): Picture {
  const [left, between, right, high] = [190, 60, 250, 50]
  const middle = MARGIN + left + between + right / 2
  const edge = middle + right / 2
  const taskY = (i: number): number => MARGIN + 26 + 32 + i * (high + 32)
  const end = crew.tasks.length === 0 ? MARGIN + 26 + 32 : taskY(crew.tasks.length)
  const plain = { asks: false, isBox: false, note: '', then: '' }
  const start: PictureNode = { ...plain, path: '__start__', kind: 'start', title: 'Message', x: middle - 42, y: MARGIN, w: 84, h: 26, then: crew.tasks[0] === undefined ? 'Reply' : taskTitle(crew.tasks[0], 0) }
  const reply: PictureNode = { ...plain, path: '__end__', kind: 'end', title: 'Reply', x: middle - 42, y: end, w: 84, h: 26 }
  const tasks = crew.tasks.map((task, i): PictureNode => ({
    ...plain, path: `task-${String(i)}`, kind: 'task', title: taskTitle(task, i), note: task.agent === null ? '' : crew.members[task.agent]?.role ?? '',
    x: edge - right, y: taskY(i), w: right, h: high, then: crew.tasks[i + 1] === undefined ? 'Reply' : taskTitle(crew.tasks[i + 1]!, i + 1), task,
  }))
  const members = crew.members.map((member, i): PictureNode => {
    const own = tasks.filter((_, t) => crew.tasks[t]!.agent === i)
    return { ...plain, path: `member-${String(i)}`, kind: 'member', title: member.role || `Member ${String(i + 1)}`, note: [member.model, ...member.tools.map((tool) => tool.name)].filter((word) => word !== '').join(', '), x: MARGIN, y: own.length > 0 ? mean(own.map((task) => task.y)) : taskY(i), w: left, h: high, then: own.map((task) => task.title).join(', '), member }
  })
  const sorted = [...members].sort((one, two) => one.y - two.y)
  sorted.forEach((member, i) => { if (i > 0) member.y = Math.max(member.y, sorted[i - 1]!.y + high + 14) })

  const lines: PictureLine[] = []
  const none = { isMaybe: false, label: '', at: { x: 0, y: 0 } }
  crew.tasks.forEach((task, i) => {
    const member = task.agent === null ? undefined : members[task.agent]
    if (member === undefined) return
    const [y0, y1, x0, x1] = [member.y + high / 2, taskY(i) + high / 2, MARGIN + left, MARGIN + left + between]
    lines.push({ ...none, kind: 'link', from: member.path, to: tasks[i]!.path, tip: null, d: `M${String(x0)},${String(round(y0))}C${String(x0 + between / 2)},${String(round(y0))} ${String(x0 + between / 2)},${String(y1)} ${String(x1)},${String(y1)}` })
  })
  const chain = [start, ...tasks, reply]
  chain.slice(1).forEach((node, i) => {
    lines.push({ ...none, kind: 'flow', from: chain[i]!.path, to: node.path, d: `M${String(middle)},${String(chain[i]!.y + chain[i]!.h)}L${String(middle)},${String(node.y)}`, tip: { x: middle, y: node.y, turn: 0 } })
  })
  let width = edge
  crew.tasks.forEach((task, i) => {
    for (const from of task.context) {
      // What comes just before is the arrow already there.
      if (!task.context_named || from === i - 1 || from === i || tasks[from] === undefined) continue
      const reach = Math.min(90, 20 + 10 * Math.abs(i - from))
      width = Math.max(width, edge + reach)
      const [y0, y1] = [taskY(from) + high / 2, taskY(i) + high / 2]
      lines.push({ ...none, kind: 'context', from: tasks[from].path, to: tasks[i]!.path, d: `M${String(edge)},${String(y0)}C${String(edge + reach * 1.3)},${String(y0)} ${String(edge + reach * 1.3)},${String(y1)} ${String(edge)},${String(y1)}`, tip: { x: edge, y: y1, turn: 90 } })
    }
  })
  return { width: width + MARGIN, height: most([end + 26, ...members.map((member) => member.y + high)]) + MARGIN, nodes: [start, ...tasks.flatMap((task, i) => [...members.filter((_, m) => crew.tasks.findIndex((one) => one.agent === m) === i), task]), ...members.filter((_, m) => !crew.tasks.some((one) => one.agent === m)), reply], lines }
}
