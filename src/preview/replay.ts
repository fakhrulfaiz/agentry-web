/** Pure helpers for a replay: which step is current, where the pointer is, and "m:ss". No UI. */
import type { ReplayStep } from '@/api/types'
import type { LivePointer } from '@/chat/use-browser-live'

/** "2:14" for 134 seconds (hours roll into minutes: "62:05"). */
export function clockText(seconds: number): string {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, '0')}`
}

/** The last step at or before `time` (seconds), or -1 before the first. `steps` are in time order. */
export function currentStepIndex(steps: readonly ReplayStep[], time: number): number {
  let found = -1
  for (let i = 0; i < steps.length; i++) {
    if ((steps[i]?.t ?? Infinity) <= time + 0.05) found = i
    else break
  }
  return found
}

/** The pointer a click step leaves: it shows at the latest click up to `time`, in video pixels. */
export function pointerAt(steps: readonly ReplayStep[], time: number): LivePointer | undefined {
  for (let i = currentStepIndex(steps, time); i >= 0; i--) {
    const step = steps[i]
    if (step?.kind === 'click' && typeof step.x === 'number' && typeof step.y === 'number') {
      return { x: step.x, y: step.y, action: 'down', at: step.t * 1000 }
    }
  }
  return undefined
}

export const REPLAY_SPEEDS = [1, 2, 4] as const
