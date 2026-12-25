/**
 * The two-line contact rows shared by Bot mode's sidebar. All inputs are
 * already loaded by `useBotRoster`; deriving here keeps the UI free of API calls.
 */
import type { Bot, Room } from '@/api/types'
import { botChats } from './room-navigation'
import { type RoomStatus } from './room-status'

export interface BotRow {
  bot: Bot
  /** The bot's private room, if one already exists. */
  roomId: string | null
  subtitle: string
  lastAt: string
  /** The bot's overall state, from its chats (needs you first), then paused. */
  status: RoomStatus
}

function subtitle(bot: Bot, status: RoomStatus, routine: string | undefined): string {
  switch (status) {
    case 'needs you': return 'Needs your approval'
    case 'working': return 'Working…'
    case 'queued': return 'Message queued'
    case 'paused': return bot.moved_to === undefined ? 'Paused' : `Moved to ${bot.moved_to}`
    default: return routine || bot.description || `@${bot.handle}`
  }
}

export function botRows(input: {
  bots: readonly Bot[]
  rooms: readonly Room[]
  statusByRoomId: Record<string, RoomStatus>
  lastAtByRoomId: Record<string, string>
  routineByBotId: Record<string, string>
  query: string
  /** What waits for you: a bot with one needs you, also when none of its rooms do (a Kanban card's chat). */
  needs: readonly { botId?: string }[]
}): BotRow[] {
  const query = input.query.trim().toLowerCase()
  const rows = input.bots
    .filter(bot => query === '' || bot.name.toLowerCase().includes(query) || bot.handle.toLowerCase().includes(query))
    .map((bot) => {
      const chats = botChats(bot.id, input.rooms)
      // Any chat that wants something speaks for the bot; "needs you" first.
      const statuses = chats.map((chat) => input.statusByRoomId[chat.id])
      const roomStatus: RoomStatus | undefined = statuses.find((value) => value === 'needs you')
        ?? statuses.find((value) => value !== undefined && value !== 'available')
      // With a room, its own state wins: a stored presence such as "working" or
      // "needs you" can be left behind by a turn or an answered approval card.
      const status: RoomStatus = input.needs.some((need) => need.botId === bot.id)
        ? 'needs you'
        : roomStatus !== undefined
        ? roomStatus
        : bot.presence === 'paused' ? 'paused' : 'available'
      return {
        bot,
        roomId: chats[0]?.id ?? null,
        subtitle: subtitle(bot, status, input.routineByBotId[bot.id]),
        status,
        lastAt: chats.map((chat) => input.lastAtByRoomId[chat.id] ?? '').sort().at(-1) ?? '',
      }
    })

  return rows.sort((a, b) => {
    if (a.lastAt === '' && b.lastAt === '') return a.bot.name.localeCompare(b.bot.name)
    if (a.lastAt === '') return 1
    if (b.lastAt === '') return -1
    const newer = b.lastAt.localeCompare(a.lastAt)
    return newer !== 0 ? newer : a.bot.name.localeCompare(b.bot.name)
  })
}
