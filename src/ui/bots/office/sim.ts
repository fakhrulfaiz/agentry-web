/**
 * Bot movement simulation in canvas space, mirroring Hermes desktop (MIT):
 * bots sit at their desk while working and rest on beanbags while idle,
 * walking between the two (through the partition door) when their status
 * changes. Pure/stepped from the scene's useFrame so it is unit-testable.
 */
import type { RoomStatus } from '../room-status'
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
}

/** Hermes rule: the CEO keeps the executive desk; working/needs-you/queued bots sit at desks, idle/paused bots rest. */
export function goalKeyFor(status: RoomStatus, isCeo: boolean): BotGoal {
  if (isCeo) return 'desk'
  return status === 'working' || status === 'needs you' || status === 'queued' ? 'desk' : 'rest'
}

export function createBotSim(id: string, seat: BotSeat, goal: BotGoal): BotSimState {
  return { id, x: seat.x, y: seat.y, facing: seat.facing, anim: 'sit', goal, seat, path: [] }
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

/**
 * Point the bot at `seat` (re-routing when the seat changes) and advance it
 * one step. `others` are the other bots' canvas positions for soft
 * separation so walkers sidestep instead of overlapping.
 */
export function stepBotSim(
  state: BotSimState,
  seat: BotSeat,
  goal: BotGoal,
  dt: number,
  others: readonly CanvasPoint[],
): void {
  if (seat.x !== state.seat.x || seat.y !== state.seat.y || seat.facing !== state.seat.facing) {
    state.seat = seat
    state.goal = goal
    state.path = officeRoute({ x: state.x, y: state.y }, seat)
  }

  const step = Math.min(dt, 0.05)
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

  // Soft separation from every other person (stationary or walking).
  for (const other of others) {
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
    state.anim = 'sit'
    state.facing = dampAngle(state.facing, state.seat.facing, step)
  } else {
    state.anim = 'walk'
  }
}
