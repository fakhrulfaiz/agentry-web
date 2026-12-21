/**
 * What the Overview lists, derived from loaded data: the bot chats that finished a turn today.
 */
import type { Bot, OAIAgentSession, Room } from '@/api/types'
import { chatHref } from '@/ui/bots/room-navigation'
import { roomTitle, type RoomStatus } from '@/ui/bots/room-status'

/** A finished bot chat on the Overview. */
export interface OverviewChat { id: string; title: string; who: string; href: string; atMs: number; bot?: Bot }

export const FINISHED_LIMIT = 30

/** A bot's chat runs as a session tagged with its room. */
export function isBotSession(session: Pick<OAIAgentSession, 'metadata'>): boolean {
  const meta = session.metadata ?? {}
  const { room_id: roomId, bot_id: botId, kind } = meta as Record<string, unknown>
  return roomId !== undefined || botId !== undefined || kind === 'room' || kind === 'room_chat' || kind === 'bot'
}

function isToday(ms: number, now: Date): boolean {
  return Number.isFinite(ms) && new Date(ms).toDateString() === now.toDateString()
}

type FinishedInput = {
  rooms: readonly Room[]
  bots: readonly Bot[]
  statusByRoomId: Record<string, RoomStatus>
  lastAtByRoomId: Record<string, string>
  now: Date
}

export function finishedToday(input: FinishedInput): OverviewChat[] {
  return finished(input, (ms) => isToday(ms, input.now))
}

/** The newest finished chats from any day, for a day when none finished yet. */
export function finishedRecently(input: FinishedInput): OverviewChat[] {
  return finished(input, (ms) => Number.isFinite(ms))
}

function finished(input: FinishedInput, keep: (ms: number) => boolean): OverviewChat[] {
  const chats = input.rooms.flatMap((room): OverviewChat[] => {
    const status = input.statusByRoomId[room.id]
    const lastAt = input.lastAtByRoomId[room.id]
    if (lastAt === undefined || room.busy || (status !== 'available' && status !== 'paused')) return []
    const atMs = Date.parse(lastAt)
    if (!keep(atMs)) return []
    const botId = room.member_bot_ids[0] ?? ''
    const bot = input.bots.find((candidate) => candidate.id === botId)
    return [{ id: room.id, title: roomTitle(room, input.bots), who: bot?.name ?? 'A bot', ...(bot === undefined ? {} : { bot }), href: chatHref(botId, undefined, room.id), atMs }]
  })
  return chats.sort((a, b) => b.atMs - a.atMs).slice(0, FINISHED_LIMIT)
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** What needs you, when something does: "2 things need you". */
export function statusHeadline(needs: number): string {
  return needs > 0 ? `${plural(needs, 'thing needs', 'things need')} you` : 'Nothing needs you'
}

/** The status line under the title: what needs you, then what is working and finished today (zero parts left out). */
export function statusDetail(input: { needs: number; botsWorking: number; finished: number }): string {
  const parts: string[] = []
  if (input.needs === 0) parts.push('Nothing needs you')
  if (input.botsWorking > 0) parts.push(`${plural(input.botsWorking, 'bot', 'bots')} working`)
  if (input.finished > 0) parts.push(`${input.finished} finished today`)
  // After a "2 things need you" lead, the rest follows it.
  return (input.needs > 0 && parts.length > 0 ? ' · ' : '') + parts.join(' · ')
}

/** "Last active 3h ago" from a short relative label (see `relativeTime`); empty when there is none. */
export function lastActiveWords(label: string): string {
  if (label === '') return ''
  if (label === 'now') return 'Active just now'
  return /^\d+[mh]$/.test(label) ? `Last active ${label} ago` : `Last active ${label}`
}

/** When a routine runs next, short: "Today 8:00 AM", "Tomorrow 8:00 AM", "Mon 8:00 AM", "Dec 30, 8:00 AM". */
export function nextRunWords(iso: string, now: Date): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(at).replace(/[\u202f\u00a0]/g, ' ')
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const days = Math.round((day(at) - day(now)) / 86_400_000)
  if (days <= 0) return `Today ${time}`
  if (days === 1) return `Tomorrow ${time}`
  if (days < 7) return `${new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(at)} ${time}`
  return `${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(at)}, ${time}`
}
