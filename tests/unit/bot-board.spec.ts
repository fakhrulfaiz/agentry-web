import { describe, expect, it } from 'vitest'
import type { Bot, Room } from '@/api/types'
import { botBoard } from '@/ui/bots/overview/bot-board'

const bot = (id: string) => ({ id, name: id }) as Bot
const room = (id: string, botId: string) => ({ id, name: `Chat ${id}`, member_bot_ids: [botId], busy: false }) as Room
const now = new Date('2026-12-26T12:00:00')
const today = new Date('2026-12-26T09:00:00')
const before = new Date('2026-12-20T09:00:00')

describe('the Board', () => {
  const board = botBoard({
    bots: [bot('idle'), bot('ada')],
    rooms: [room('old', 'ada'), room('done', 'ada'), room('asks', 'ada'), room('broke', 'ada')],
    statusByRoomId: { old: 'available', done: 'available', asks: 'needs you', broke: 'available' },
    lastAtByRoomId: { old: before.toISOString(), done: today.toISOString(), asks: before.toISOString(), broke: today.toISOString() },
    filesByRoomId: { done: [...Array.from({ length: 6 }, (_, i) => ({ path: `f${i}`, name: `f${i}`, atMs: today.getTime() })), { path: 'x', name: 'x', atMs: before.getTime() }] },
    failedRoomIds: new Set(['broke']),
    now,
  })
  it('has the bots with work first, and chats that are active or from today', () => {
    expect(board.map((one) => one.bot.id)).toEqual(['ada', 'idle'])
    expect(board[0].chats.map((chat) => [chat.id, chat.tone])).toEqual([['done', 'quiet'], ['broke', 'failed'], ['asks', 'needs']])
  })
  it('shows only files of today, four at most', () => {
    expect(board[0].chats[0]).toMatchObject({ more: 2 })
    expect(board[0].chats[0].results).toHaveLength(4)
  })
})
