/**
 * What the Overview lists, derived from loaded data: agent chats running now, and the last chats
 * (agents and bots) that finished a turn today. Bot chats are rooms; agent chats are sessions.
 */
import type { Bot, OAIAgent, OAIAgentSession, Room } from '@/api/types'
import { sessionTitle } from '@/ui/shell/group'
import { chatHref } from '@/ui/bots/room-navigation'
import { roomTitle, type RoomStatus } from '@/ui/bots/room-status'

/** A chat on the Overview: `bot` is set for a bot's chat, `agent` for an agent chat (for its avatar). */
export interface OverviewChat { id: string; title: string; who: string; href: string; atMs: number; bot?: Bot; agent?: OAIAgent }

export const FINISHED_LIMIT = 30

/** A bot's chat runs as a session tagged with its room; the Overview lists those through rooms instead. */
export function isBotSession(session: Pick<OAIAgentSession, 'metadata'>): boolean {
  const meta = session.metadata ?? {}
  const { room_id: roomId, bot_id: botId, kind } = meta as Record<string, unknown>
  return roomId !== undefined || botId !== undefined || kind === 'room' || kind === 'room_chat' || kind === 'bot'
}

function sessionRow(session: OAIAgentSession): OverviewChat {
  return {
    id: session.id,
    title: sessionTitle(session),
    who: session.agent.name?.trim() || 'Chat',
    agent: session.agent,
    href: `/c/${encodeURIComponent(session.id)}`,
    atMs: session.last_active_at * 1000,
  }
}

export function runningNow(sessions: readonly OAIAgentSession[]): OverviewChat[] {
  return sessions
    .filter((session) => session.status === 'in_progress' && !isBotSession(session))
    .map(sessionRow)
    .sort((a, b) => b.atMs - a.atMs)
}

function isToday(ms: number, now: Date): boolean {
  return Number.isFinite(ms) && new Date(ms).toDateString() === now.toDateString()
}

export function finishedToday(input: {
  sessions: readonly OAIAgentSession[]
  rooms: readonly Room[]
  bots: readonly Bot[]
  statusByRoomId: Record<string, RoomStatus>
  lastAtByRoomId: Record<string, string>
  now: Date
}): OverviewChat[] {
  const agentChats = input.sessions
    .filter((session) => session.status === 'idle' && !isBotSession(session) && isToday(session.last_active_at * 1000, input.now))
    .map(sessionRow)
  const botChats = input.rooms.flatMap((room): OverviewChat[] => {
    const status = input.statusByRoomId[room.id]
    const lastAt = input.lastAtByRoomId[room.id]
    if (lastAt === undefined || room.busy || (status !== 'available' && status !== 'paused')) return []
    const atMs = Date.parse(lastAt)
    if (!isToday(atMs, input.now)) return []
    const botId = room.member_bot_ids[0] ?? ''
    const bot = input.bots.find((candidate) => candidate.id === botId)
    return [{ id: room.id, title: roomTitle(room, input.bots), who: bot?.name ?? 'A bot', ...(bot === undefined ? {} : { bot }), href: chatHref(botId, undefined, room.id), atMs }]
  })
  return [...agentChats, ...botChats].sort((a, b) => b.atMs - a.atMs).slice(0, FINISHED_LIMIT)
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** The page's answer, as its headline: what needs you. */
export function statusHeadline(needs: number): string {
  return needs > 0 ? `${plural(needs, 'thing needs', 'things need')} you.` : 'Nothing needs you.'
}

/** The line under the headline: the day, then what is working, running and finished (zero parts left out). */
export function statusDetail(input: { day: string; botsWorking: number; chatsRunning: number; finished: number }): string {
  const parts = [input.day]
  if (input.botsWorking > 0) parts.push(`${plural(input.botsWorking, 'bot', 'bots')} working`)
  if (input.chatsRunning > 0) parts.push(`${plural(input.chatsRunning, 'chat', 'chats')} running`)
  if (input.finished > 0) parts.push(`${input.finished} finished today`)
  return parts.join(' · ')
}

/** "Last active 3h ago" from a short relative label (see `relativeTime`); empty when there is none. */
export function lastActiveWords(label: string): string {
  if (label === '') return ''
  if (label === 'now') return 'Active just now'
  return /^\d+[mh]$/.test(label) ? `Last active ${label} ago` : `Last active ${label}`
}
