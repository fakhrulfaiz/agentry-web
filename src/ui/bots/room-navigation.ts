/**
 * Each bot has one chat, stored by the API as its `dm` room. Find or create that
 * room and build the chat's address; navigation stays with the caller.
 */
import { api } from '@/api/client'
import type { Bot, Room } from '@/api/types'

/** The address of a bot's chat, optionally on the session that owns an approval. */
export function chatHref(botId: string, session?: string): string {
  const href = `/bots/${encodeURIComponent(botId)}`
  return session === undefined ? href : `${href}?session=${encodeURIComponent(session)}`
}

/** Creations in flight, so two quick callers share one room. */
const creating = new Map<string, Promise<Room>>()

export async function openPrivateRoom(bot: Bot, rooms: readonly Room[]): Promise<string> {
  const existing = rooms.find(
    (room) => room.kind === 'dm' && room.member_bot_ids.length === 1 && room.member_bot_ids[0] === bot.id,
  )
  if (existing !== undefined) return existing.id
  let pending = creating.get(bot.id)
  if (pending === undefined) {
    pending = api.createRoom({ kind: 'dm', member_bot_ids: [bot.id] }).finally(() => creating.delete(bot.id))
    creating.set(bot.id, pending)
  }
  return (await pending).id
}
