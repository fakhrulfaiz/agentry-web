/**
 * A bot has many chats, each stored by the API as a `dm` room. Find or create
 * one and build its address; navigation stays with the caller.
 */
import { api } from '@/api/client'
import type { Bot, Room } from '@/api/types'

/** The address of a bot's chat: its latest, or `chat`; optionally on the session that owns an approval. */
export function chatHref(botId: string, session?: string, chat?: string): string {
  const query = new URLSearchParams()
  if (chat !== undefined) query.set('chat', chat)
  if (session !== undefined) query.set('session', session)
  const text = query.toString().replace(/\+/g, '%20')
  return `/bots/${encodeURIComponent(botId)}${text === '' ? '' : `?${text}`}`
}

/** The bot's chats, most recently active first. */
export function botChats(botId: string, rooms: readonly Room[]): Room[] {
  return rooms
    .filter((room) => room.kind === 'dm' && room.member_bot_ids.length === 1 && room.member_bot_ids[0] === botId)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

/** Creations in flight, so two quick callers share one room. */
const creating = new Map<string, Promise<Room>>()

export async function openPrivateRoom(bot: Bot, rooms: readonly Room[]): Promise<string> {
  const existing = botChats(bot.id, rooms)[0]
  if (existing !== undefined) return existing.id
  let pending = creating.get(bot.id)
  if (pending === undefined) {
    pending = api.createRoom({ member_bot_ids: [bot.id] }).finally(() => creating.delete(bot.id))
    creating.set(bot.id, pending)
  }
  return (await pending).id
}
