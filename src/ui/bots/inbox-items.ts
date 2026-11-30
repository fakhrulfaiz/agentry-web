/** Groups the roster for the inbox: chats being worked on, then the latest activity. */
import type { Bot } from '@/api/types'
import { botRows } from './bot-rows'
import { chatHref } from './room-navigation'
import type { BotRosterState } from './use-bot-roster'

export interface InboxItem { bot: Bot; href: string; at: string; status: string }

const RECENT_LIMIT = 20

export function inboxSections(roster: Pick<BotRosterState, 'bots' | 'rooms' | 'statusByRoomId' | 'lastAtByRoomId' | 'routineByBotId' | 'needs'>) {
  const needing = new Set(roster.needs.map((need) => need.roomId))
  const working: InboxItem[] = []
  const recent: InboxItem[] = []
  // `botRows` is already ordered newest first.
  for (const row of botRows({ ...roster, query: '' })) {
    if (row.roomId === null || needing.has(row.roomId)) continue
    const status = roster.statusByRoomId[row.roomId]
    const item = { bot: row.bot, href: chatHref(row.bot.id), at: row.lastAt, status: row.subtitle }
    if (status === 'working' || status === 'queued') working.push(item)
    else if (row.lastAt !== '') recent.push(item)
  }
  return { working, recent: recent.slice(0, RECENT_LIMIT) }
}
