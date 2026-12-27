'use client'

/**
 * A bot's state as a small mark and plain words: working (pulsing accent), needs you (warning),
 * paused (muted), nothing when available. The mascot inside shows it with its face too. Words come from `roomStatus`, so they match the room header.
 */
import { StatusDot } from '@astryxdesign/core/StatusDot'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { BotMoodContext, moodOf } from './BotAvatar'
import type { RoomStatus } from './room-status'

const styles = stylex.create({
  wrap: { position: 'relative', display: 'inline-flex', flexShrink: 0 },
  dot: { position: 'absolute', insetBlockEnd: 0, insetInlineEnd: 0 },
})

const MARKS: Record<Exclude<RoomStatus, 'available'>, { variant: 'accent' | 'warning' | 'neutral'; pulsing: boolean; words: string }> = {
  working: { variant: 'accent', pulsing: true, words: 'Working' },
  queued: { variant: 'accent', pulsing: true, words: 'Has a message waiting' },
  'needs you': { variant: 'warning', pulsing: true, words: 'Needs you' },
  paused: { variant: 'neutral', pulsing: false, words: 'Paused' },
}

/** The words for a state, for tooltips and cards. */
export function statusWords(status: RoomStatus): string {
  return status === 'available' ? 'Available' : MARKS[status].words
}

/** The theme colour a state's dot uses (for words that sit beside the mark). */
export function statusVariant(status: RoomStatus): 'accent' | 'warning' | 'neutral' | null {
  return status === 'available' ? null : MARKS[status].variant
}

/** Puts the state mark on the corner of an avatar; renders the avatar alone when available. */
export function WithStatusMark({ status, children }: { status: RoomStatus; children: ReactNode }) {
  if (status === 'available') return <>{children}</>
  const mark = MARKS[status]
  return (
    <span {...stylex.props(styles.wrap)}>
      <BotMoodContext value={moodOf(status)}>{children}</BotMoodContext>
      <StatusDot variant={mark.variant} isPulsing={mark.pulsing} label={mark.words} tooltip={mark.words} xstyle={styles.dot} />
    </span>
  )
}
