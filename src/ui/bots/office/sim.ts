/**
 * Bot movement simulation in canvas space, mirroring Hermes desktop (MIT):
 * bots sit at their desk while working and rest on beanbags while idle,
 * walking between the two (through the partition door) when their status
 * changes. Bots arrive through the entrance, and resting ones now and then
 * stroll to a spot in the office and come back. Pure/stepped from the scene's useFrame so it is unit-testable.
 */
import type { RoomStatus } from '../room-status'
import { OFFICE_DOOR_X, SCALE, WORLD_W } from './layout'
import { officeRoute, type CanvasPoint } from './routing'

export type RigAnim = 'idle' | 'walk' | 'run' | 'sit'
export type BotGoal = 'desk' | 'rest'

export interface BotSeat extends CanvasPoint {
  facing: number
}

export interface BotSimState {
  id: string
  x: number
  y: number
  facing: number
  anim: RigAnim
  goal: BotGoal
  seat: BotSeat
  path: CanvasPoint[]
  /** Seconds before the bot comes through the entrance (hidden until then). */
  wait: number
  /** Where a resting bot is strolling to, and how long it still lingers there. */
  stroll: { spot: BotSeat; linger: number; isErrand?: boolean } | null
  /** Seconds of sitting left before the next stroll. */
  nextStroll: number
}

const spot = (x: number, y: number, lookX: number, lookY: number): BotSeat => ({
  x,
  y,
  facing: Math.atan2(lookX - x, lookY - y),
})

/** Places worth getting up for: pantry, couch, plants, windows, the work area. */
export const STROLL_SPOTS: readonly BotSeat[] = [
  spot(1610, 1650, 1720, 1800),
  spot(1370, 1450, 1370, 1540),
  spot(1375, 215, 1375, 120),
  spot(1700, 620, 1800, 620),
  spot(1435, 780, 1435, 1000),
  spot(1430, 1050, 1300, 900),
  spot(1135, 480, 900, 480),
  spot(620, 185, 620, 400),
  spot(1690, 700, 1800, 620),
  spot(620, 800, 620, 960),
]

/** At most this many bots are up and about at once. */
export const MAX_STROLLERS = 2

/** Just inside the south entrance. */
export const ENTRANCE: CanvasPoint = { x: (OFFICE_DOOR_X + WORLD_W / 2) / SCALE, y: 1730 }

const LOBBY_Y = 1420

const between = (min: number, max: number) => min + Math.random() * (max - min)

/** Hermes rule: the CEO keeps the executive desk; working/needs-you/queued bots sit at desks, idle/paused bots rest. */
export function goalKeyFor(status: RoomStatus, isCeo: boolean): BotGoal {
  if (isCeo) return 'desk'
  return status === 'working' || status === 'needs you' || status === 'queued' ? 'desk' : 'rest'
}

/** A bot at its seat, or with `enterAfter` seconds, waiting to walk in. */
export function createBotSim(id: string, seat: BotSeat, goal: BotGoal, enterAfter?: number): BotSimState {
  const base = { id, goal, seat, stroll: null, nextStroll: between(3, 15) }
  if (enterAfter === undefined) {
    return { ...base, x: seat.x, y: seat.y, facing: seat.facing, anim: 'sit', path: [], wait: 0 }
  }
  // Walk up past the couch before cutting across the rest room.
  const lobby = { x: ENTRANCE.x, y: LOBBY_Y }
  const path = goal === 'desk' ? officeRoute(ENTRANCE, seat, true) : [lobby, ...officeRoute(lobby, seat)]
  return { ...base, ...ENTRANCE, facing: Math.PI, anim: 'walk', path, wait: enterAfter }
}

const TURN_RATE = 10
/** Canvas units/sec (~2.1 world units/s walk; faster when heading to a desk to work). */
const SPEED_TO_DESK = 170
const SPEED_TO_REST = 115
const ARRIVE_EPS = 5
/** Personal-space diameter in canvas units (PERSON_RADIUS 0.34 world × 2 ÷ SCALE). */
const SEPARATION_DIST = 44

function dampAngle(current: number, target: number, dt: number): number {
  let diff = target - current
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  return current + diff * Math.min(1, TURN_RATE * dt)
}

/** Send a bot somewhere for a while, whatever it is doing; it goes back to its seat afterwards. */
export function sendOnErrand(state: BotSimState, spot: BotSeat, linger = 6): void {
  state.wait = 0
  state.stroll = { spot, linger, isErrand: true }
  state.path = officeRoute({ x: state.x, y: state.y }, spot)
}

/**
 * Point the bot at `seat` (re-routing when the seat changes) and advance it
 * one step. `others` are the other bots' canvas positions for soft
 * separation so walkers sidestep instead of overlapping. With `canStroll` a
 * resting bot may get up for a while.
 */
export function stepBotSim(
  state: BotSimState,
  seat: BotSeat,
  goal: BotGoal,
  dt: number,
  others: readonly CanvasPoint[],
  canStroll = false,
): void {
  const step = Math.min(dt, 0.05)
  if (state.wait > 0) {
    state.wait -= step
    return
  }

  if (seat.x !== state.seat.x || seat.y !== state.seat.y || seat.facing !== state.seat.facing) {
    state.seat = seat
    state.goal = goal
    // An errand finishes first; the walk home then ends at the new seat.
    if (!state.stroll?.isErrand) {
      state.stroll = null
      state.path = officeRoute({ x: state.x, y: state.y }, seat, goal === 'desk')
    }
  }

  if (state.path.length === 0) {
    if (state.stroll) {
      state.stroll.linger -= step
      if (state.stroll.linger <= 0) {
        state.stroll = null
        state.nextStroll = between(12, 35)
        state.path = officeRoute({ x: state.x, y: state.y }, state.seat)
      }
    } else if (canStroll && state.goal === 'rest') {
      state.nextStroll -= step
      if (state.nextStroll <= 0) {
        const free = STROLL_SPOTS.filter((s) => others.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > SEPARATION_DIST * 2))
        const target = free[Math.floor(Math.random() * free.length)]
        if (target) {
          state.stroll = { spot: target, linger: between(3, 8) }
          state.path = officeRoute({ x: state.x, y: state.y }, target)
        }
      }
    }
  }

  let moving = false

  if (state.path.length > 0) {
    const target = state.path[0]!
    const dx = target.x - state.x
    const dy = target.y - state.y
    const dist = Math.hypot(dx, dy)
    const speed = goal === 'desk' ? SPEED_TO_DESK : SPEED_TO_REST
    if (dist <= ARRIVE_EPS) {
      state.path.shift()
    } else {
      const stepLen = Math.min(dist, speed * step)
      state.x += (dx / dist) * stepLen
      state.y += (dy / dist) * stepLen
      state.facing = dampAngle(state.facing, Math.atan2(dx, dy), step)
      moving = true
      if (stepLen >= dist - ARRIVE_EPS) state.path.shift()
    }
  }

  // Soft separation, for walkers only (a passer-by must not shove someone off
  // their seat) and not on the last step, so a shared seat can still be reached.
  const last = state.path.length === 1 ? state.path[0] : undefined
  const arriving = last !== undefined && Math.hypot(last.x - state.x, last.y - state.y) < SEPARATION_DIST
  for (const other of moving && !arriving ? others : []) {
    const dx = state.x - other.x
    const dy = state.y - other.y
    const d2 = dx * dx + dy * dy
    if (d2 >= SEPARATION_DIST * SEPARATION_DIST) continue
    if (d2 < 1e-8) {
      state.x += SEPARATION_DIST * 0.25
      continue
    }
    const d = Math.sqrt(d2)
    const push = ((SEPARATION_DIST - d) / d) * 0.25
    state.x += dx * push
    state.y += dy * push
  }

  if (!moving && state.path.length === 0) {
    state.anim = state.stroll ? 'idle' : 'sit'
    state.facing = dampAngle(state.facing, state.stroll?.spot.facing ?? state.seat.facing, step)
  } else {
    state.anim = 'walk'
  }
}
