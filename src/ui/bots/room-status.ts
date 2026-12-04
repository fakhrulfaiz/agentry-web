/**
 * Status language for bot contacts and rooms. The rules are pure so the sidebar,
 * roster and room header all use the same words from the same stored state.
 */
import type { Bot, BotPresence, Room, RoomMessage } from '@/api/types'

export type RoomStatus = 'available' | 'working' | 'queued' | 'needs you' | 'paused'

export interface RoomStatusInput {
  busy: boolean
  /** Lines accepted while the current turn owns the room. */
  queued: number
  /** An approval card on the acting session that the owner has not answered. */
  needsYou: boolean
  activePresence: BotPresence
}

/** Needs-you outranks working/queued: a stalled turn is what the owner must act on. */
export function roomStatus(input: RoomStatusInput): RoomStatus {
  if (input.needsYou) return 'needs you'
  if (input.activePresence === 'paused') return 'paused'
  if (input.queued > 0) return 'queued'
  if (input.busy) return 'working'
  return 'available'
}

export function botStatusLabel(presence: BotPresence): RoomStatus {
  return presence === 'needs_you' ? 'needs you' : presence
}

/** The room name shown in the roster and the needs-you inbox (DMs use the bot's name). */
export function roomTitle(room: Room, bots: readonly Bot[]): string {
  if (room.name) return room.name
  if (room.kind === 'dm') {
    const member = bots.find((bot) => bot.id === room.member_bot_ids[0])
    return member?.name ?? 'Chat'
  }
  return 'Group room'
}

export interface RoomApproval {
  sessionId: string
  actionId: string
  prompt: string
}

/** Older approval lines carry the action id in their text (`prompt (id)`), possibly over several lines. */
const LEGACY_APPROVAL = /^(.*)\s+\(([^()]+)\)$/s

export function approvalPrompt(text: string): string {
  return LEGACY_APPROVAL.exec(text)?.[1] ?? text
}

export function approvalsIn(messages: readonly RoomMessage[]): RoomApproval[] {
  const found: RoomApproval[] = []
  for (const message of messages) {
    if (message.role !== 'approval' || message.session_id === null) continue
    const match = LEGACY_APPROVAL.exec(message.text)
    if (message.action !== undefined) {
      found.push({ sessionId: message.session_id, actionId: message.action.id, prompt: message.text })
    } else if (match !== null) {
      found.push({ sessionId: message.session_id, actionId: match[2] ?? '', prompt: match[1] ?? '' })
    }
  }
  return found.filter((item) => item.actionId !== '')
}
