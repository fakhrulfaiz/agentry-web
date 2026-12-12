'use client'

/** A small dot for a bot whose computer is starting or can't be reached; nothing for every other state. */
import { StatusDot } from '@astryxdesign/core/StatusDot'
import type { BotComputer } from '@/api/types'
import { badgeState } from './computer'

export function ComputerBadge({ row }: { row: BotComputer | undefined }) {
  const state = badgeState(row)
  if (state === null) return null
  return state === 'starting'
    ? <StatusDot variant="accent" isPulsing label="Its computer is starting" tooltip="Its computer is starting" />
    : <StatusDot variant="error" label="Can’t reach its computer" tooltip="Can’t reach its computer" />
}
