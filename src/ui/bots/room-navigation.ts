/**
 * Find or create the private room shared with one bot. Navigation stays with
 * the caller so the launcher and the sidebar can both use this rule.
 */
import { api } from '@/api/client'
import type { Bot, Room } from '@/api/types'

export async function openPrivateRoom(bot: Bot, rooms: readonly Room[]): Promise<string> {
  const existing = rooms.find(
    (room) => room.kind === 'dm' && room.member_bot_ids.length === 1 && room.member_bot_ids[0] === bot.id,
  )
  const room = existing ?? await api.createRoom({ kind: 'dm', member_bot_ids: [bot.id] })
  return room.id
}
