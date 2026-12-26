/** The Board's content: each bot, its chats that are active or finished today, and the files those chats made today. Pure. */
import type { Bot, Room } from '@/api/types'
import { chatHref } from '@/ui/bots/room-navigation'
import { roomTitle, type RoomStatus } from '@/ui/bots/room-status'
import type { LinkTone } from '@/ui/shared/LinkedColumns'

/** Files shown under one chat; the rest is a count. */
const RESULTS_SHOWN = 4

export interface BoardFile { path: string; name: string; atMs: number }
export interface BoardChat { id: string; title: string; href: string; status: RoomStatus | 'failed'; atMs: number; tone: LinkTone; results: BoardFile[]; more: number }
export interface BoardBot { bot: Bot; chats: BoardChat[] }

const TONE: Partial<Record<BoardChat['status'], LinkTone>> = { 'needs you': 'needs', working: 'working', queued: 'working', failed: 'failed' }

const isToday = (ms: number, now: Date) => Number.isFinite(ms) && new Date(ms).toDateString() === now.toDateString()

/** Rooms that belong on the Board, the newest first. */
export function boardRooms(rooms: readonly Room[], statusByRoomId: Record<string, RoomStatus>, lastAtByRoomId: Record<string, string>, now: Date): Room[] {
  const at = (room: Room) => Date.parse(lastAtByRoomId[room.id] ?? '')
  return rooms
    .filter((room) => TONE[statusByRoomId[room.id] ?? 'available'] !== undefined || isToday(at(room), now))
    .sort((a, b) => (at(b) || 0) - (at(a) || 0))
}

/**
 * @param bots - in the order to show; the ones without work go last.
 * @param filesByRoomId - what each chat made, newest first.
 * @param failedRoomIds - chats with an open problem.
 */
export function botBoard(input: {
  bots: readonly Bot[]
  rooms: readonly Room[]
  statusByRoomId: Record<string, RoomStatus>
  lastAtByRoomId: Record<string, string>
  filesByRoomId: Readonly<Record<string, readonly BoardFile[]>>
  failedRoomIds: ReadonlySet<string>
  now: Date
}): BoardBot[] {
  const rooms = boardRooms(input.rooms, input.statusByRoomId, input.lastAtByRoomId, input.now)
  const all = input.bots.map((bot): BoardBot => ({
    bot,
    chats: rooms.filter((room) => room.member_bot_ids[0] === bot.id).map((room): BoardChat => {
      const known = input.statusByRoomId[room.id] ?? 'available'
      const status = TONE[known] === undefined && input.failedRoomIds.has(room.id) ? 'failed' : known
      const files = (input.filesByRoomId[room.id] ?? []).filter((file) => isToday(file.atMs, input.now))
      return {
        id: room.id, title: roomTitle(room, input.bots), href: chatHref(bot.id, undefined, room.id), status, tone: TONE[status] ?? 'quiet',
        atMs: Date.parse(input.lastAtByRoomId[room.id] ?? ''), results: files.slice(0, RESULTS_SHOWN), more: Math.max(files.length - RESULTS_SHOWN, 0),
      }
    }),
  }))
  return [...all.filter((one) => one.chats.length > 0), ...all.filter((one) => one.chats.length === 0)]
}
