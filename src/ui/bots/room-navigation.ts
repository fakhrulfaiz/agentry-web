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

/** The bot's chats in Bot mode and channels, most recently active first; those of the Ask Agentry button are left out. */
export function botChats(botId: string, rooms: readonly Room[]): Room[] {
  return everyChat(botId, rooms).filter((room) => room.place === undefined)
}

/** All of the bot's chats, most recently active first, for a list to pick from. */
export function everyChat(botId: string, rooms: readonly Room[]): Room[] {
  return rooms
    .filter((room) => room.kind === 'dm' && room.member_bot_ids.length === 1 && room.member_bot_ids[0] === botId)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

/** Creations in flight, so two quick callers share one room. */
const creating = new Map<string, Promise<Room>>()

/** The bot's latest chat, made when there is none; `place` asks for one of the Ask Agentry button's. */
export async function openPrivateRoom(bot: Bot, rooms: readonly Room[], place?: Room['place']): Promise<string> {
  const existing = everyChat(bot.id, rooms).find((room) => room.place === place)
  if (existing !== undefined) return existing.id
  const key = `${bot.id} ${place ?? ''}`
  let pending = creating.get(key)
  if (pending === undefined) {
    pending = api.createRoom({ member_bot_ids: [bot.id], ...(place === undefined ? {} : { place }) }).finally(() => creating.delete(key))
    creating.set(key, pending)
  }
  return (await pending).id
}
