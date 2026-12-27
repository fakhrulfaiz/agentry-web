'use client'

/** The axis under lanes of a trajectory: real time or equal room, room ahead while work goes on, and its marks. */
import { useMemo } from 'react'
import { evenScale, markEvery, momentsOf, roomAhead, timeScale, type Lane, type Scale } from '@/agents/branches'
import type { PictureMark } from '@/ui/shared/BranchPicture'

const MARKS = 4

/** `45s`, `2m`, `1m 30s`, `2h`. */
export function markWords(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes >= 60) return seconds % 3600 === 0 ? `${minutes / 60}h` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  return seconds % 60 === 0 ? `${minutes}m` : `${minutes}m ${seconds % 60}s`
}

/**
 * @param spans - when work went on, oldest first (one per turn); the last may have no end yet.
 * @param isActual - false gives every moment the same room.
 */
export function useLanesAxis(lanes: readonly Lane[], spans: readonly { start: number; end?: number }[], now: number, isActual = true): { scale: Scale; marks: PictureMark[] } | null {
  return useMemo(() => {
    const whole = spans.map((span) => ({ start: span.start, end: span.end ?? roomAhead(span.start, now) }))
    // Work that outlives its turn (a subagent in the background) still belongs on the axis.
    const moments = momentsOf(lanes, now)
    if (moments.length === 0) return null
    if (!isActual) {
      const scale = evenScale(moments)
      return scale && { scale, marks: [] }
    }
    const scale = timeScale([...whole, ...lanes.flatMap((lane) => lane.bars.map((bar) => ({ start: bar.start, end: bar.end ?? now })))])
    if (!scale) return null
    if (whole.length > 1) {
      // Many turns: number them, and leave out the ones without room for a number.
      let last = -1
      const marks = whole.flatMap((span, i): PictureMark[] => {
        if (scale.at(span.start) - last < 0.12) return []
        last = scale.at(span.start)
        return [{ at: span.start, label: `Turn ${i + 1}` }]
      })
      return { scale, marks }
    }
    const from = scale.from
    const every = markEvery(scale.to - from, MARKS)
    const marks: PictureMark[] = []
    for (let s = 0; from + s < scale.to; s += every) marks.push({ at: from + s, label: markWords(s) })
    return { scale, marks }
  }, [lanes, spans, now, isActual])
}
