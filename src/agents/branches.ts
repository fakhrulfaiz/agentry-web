/**
 * Work that splits and comes together again, as lanes for `BranchPicture`: one lane per agent (or workflow step), bars for what
 * it did, and where it left and rejoined the lane that started it. Pure; it draws only recorded times.
 */

export type LaneStatus = 'working' | 'needs' | 'done' | 'failed' | 'stopped'

/** One thing a lane did. Neighbours with the same `kind` become one bar. */
export interface LaneStep {
  id: string
  kind: string
  label(count: number): string
  start: number
  /** Absent while it runs. */
  end?: number
  failed?: boolean
  /** The agent waited before it, so it is a bar of its own: a bar never covers waiting. */
  afterPause?: boolean
}

export interface LaneBar {
  /** The first step in it: what a click opens. */
  id: string
  /** Every step in it. */
  ids: string[]
  label: string
  /** What kind of work: `think` is a thin line, the others get an icon. */
  kind?: string
  start: number
  end?: number
  failed: boolean
}

export interface Lane {
  id: string
  name: string
  status: LaneStatus
  /** When it began and ended, when that is known apart from its bars (it can wait at both ends). */
  startedAt?: number
  endedAt?: number
  /** Beside the name: what it does now, or what came out. */
  note?: string
  /** The lane it came from; absent for the main one. */
  parentId?: string
  forkAt?: number
  /** When the parent went on with its result; absent when it never did. */
  joinAt?: number
  bars: LaneBar[]
}

/** Neighbours of one kind as one bar. A failed step stays on its own, so that it is seen. */
export function joinSteps(steps: readonly LaneStep[]): LaneBar[] {
  const out: (LaneBar & { kind: string; labelOf: LaneStep['label'] })[] = []
  for (const step of [...steps].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1)
    const failed = step.failed === true
    if (last && last.kind === step.kind && step.afterPause !== true && !failed && !last.failed) {
      last.ids.push(step.id)
      last.label = last.labelOf(last.ids.length)
      if (step.end === undefined || last.end === undefined) delete last.end
      else last.end = Math.max(last.end, step.end)
      continue
    }
    out.push({ id: step.id, ids: [step.id], label: step.label(1), start: step.start, ...(step.end === undefined ? {} : { end: step.end }), failed, kind: step.kind, labelOf: step.label })
  }
  return out.map(({ labelOf: _label, ...bar }) => bar)
}

/** Child times are whole seconds, the parent's are not: within this many seconds they count as the same moment. */
const SAME_MOMENT = 1

/** The parent's first own work after `end`, or nothing when it did none. */
export function joinTime(parent: readonly LaneStep[], end: number | undefined): number | undefined {
  if (end === undefined) return undefined
  const next = parent.map((step) => step.start).filter((start) => start >= end - SAME_MOMENT)
  return next.length === 0 ? undefined : Math.max(Math.min(...next), end)
}

/** Every moment the lanes hold, for the scale. */
export function momentsOf(lanes: readonly Lane[], now: number): number[] {
  return lanes.flatMap((lane) => [
    ...lane.bars.flatMap((bar) => [bar.start, bar.end ?? now]),
    ...(lane.forkAt === undefined ? [] : [lane.forkAt]),
    ...(lane.joinAt === undefined ? [] : [lane.joinAt]),
  ])
}

/** A time axis from 0 to 1, in straight pieces. */
export interface Scale {
  at(time: number): number
  timeAt(x: number): number
  from: number
  to: number
}

function scaleOf(points: [number, number][]): Scale {
  const walk = (value: number, from: 0 | 1, to: 0 | 1): number => {
    const last = points.length - 1
    if (value <= points[0][from]) return points[0][to]
    for (let i = 1; i <= last; i += 1) {
      const a = points[i - 1]
      const b = points[i]
      if (value <= b[from]) return a[to] + ((value - a[from]) / (b[from] - a[from] || 1)) * (b[to] - a[to])
    }
    return points[last][to]
  }
  return { at: (time) => walk(time, 0, 1), timeAt: (x) => walk(x, 1, 0), from: points[0][0], to: points[points.length - 1][0] }
}

/** Quiet time between messages is drawn as this share of the working time, however long it was. */
const GAP = 0.03

/**
 * Real time, with the quiet time between `spans` (the turns) squeezed.
 * @param spans - when work went on; they may touch or overlap.
 */
export function timeScale(spans: readonly { start: number; end: number }[]): Scale | null {
  const merged: { start: number; end: number }[] = []
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1)
    if (last && span.start <= last.end + SAME_MOMENT) last.end = Math.max(last.end, span.end)
    else merged.push({ start: span.start, end: Math.max(span.end, span.start) })
  }
  if (merged.length === 0) return null
  const worked = merged.reduce((sum, span) => sum + (span.end - span.start), 0) || 1
  const gap = worked * GAP
  const whole = worked + gap * (merged.length - 1)
  const points: [number, number][] = []
  let x = 0
  for (const [i, span] of merged.entries()) {
    if (i > 0) x += gap
    points.push([span.start, x / whole])
    x += span.end - span.start
    points.push([span.end, x / whole])
  }
  if (points.at(-1)![1] <= points[0][1]) points[points.length - 1] = [points[0][0] + 1, 1]
  return scaleOf(points)
}

/** The same room between any two moments, whatever time passed. */
export function evenScale(moments: readonly number[]): Scale | null {
  const list = [...new Set(moments)].sort((a, b) => a - b)
  if (list.length === 0) return null
  if (list.length === 1) list.push(list[0] + 1)
  return scaleOf(list.map((time, i) => [time, i / (list.length - 1)]))
}

/** The end of the axis while work goes on: some way ahead, so that it moves only now and then and the running bar grows into it. */
export function roomAhead(start: number, now: number): number {
  const passed = Math.max(now - start, 1)
  let room = 10
  while (room < passed * 1.05) room *= 1.5
  return start + room
}

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 43200, 86400]

/** Round seconds for the marks of one stretch of work, at most `most` of them. */
export function markEvery(seconds: number, most: number): number {
  return STEPS.find((step) => seconds / step <= most) ?? Math.ceil(seconds / most / 86400) * 86400
}
