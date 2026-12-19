import { describe, expect, it } from 'vitest'
import type { Bot, Room } from '@/api/types'
import { botRows } from '@/ui/bots/bot-rows'

function bot(id: string, overrides: Partial<Bot> = {}): Bot {
  return {
    id, bot_id: id, object: 'bot', source_agent_id: null,
    name: id.replace('bot_', ''), description: null, handle: id.replace('bot_', ''), greeting: null,
    social_prompt: null, presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
    ...overrides,
  }
}

function dm(id: string, botId: string): Room {
  return {
    id, object: 'room', kind: 'dm', name: null, member_bot_ids: [botId], busy: false,
    created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
  }
}

function derive(overrides: Partial<Parameters<typeof botRows>[0]> = {}) {
  return botRows({
    bots: [], rooms: [], statusByRoomId: {}, lastAtByRoomId: {}, routineByBotId: {}, query: '', needs: [],
    ...overrides,
  })
}

describe('botRows', () => {
  it('marks a bot that waits for you outside its rooms, such as on a Kanban card', () => {
    const rows = derive({ bots: [bot('bot_ada')], needs: [{ botId: 'bot_ada' }] })
    expect(rows[0]?.status).toBe('needs you')
  })

  it('puts a pending approval above the bot’s routine', () => {
    const rows = derive({
      bots: [bot('bot_ada')], rooms: [dm('dm_ada', 'bot_ada')],
      statusByRoomId: { dm_ada: 'needs you' },
      routineByBotId: { bot_ada: 'Weekdays at 7:30 AM' },
    })
    expect(rows[0]?.subtitle).toBe('Needs your approval')
  })

  it('uses the routine as the subtitle of an available bot', () => {
    const rows = derive({
      bots: [bot('bot_ada')],
      routineByBotId: { bot_ada: 'Weekdays at 7:30 AM' },
    })
    expect(rows[0]?.subtitle).toBe('Weekdays at 7:30 AM')
  })

  it('falls back to the handle for a bot with no room, routine or description', () => {
    const rows = derive({ bots: [bot('bot_ada')] })
    expect(rows[0]).toMatchObject({ roomId: null, subtitle: '@ada', lastAt: '' })
  })

  it('orders dated rooms newest first and rows without an activity time last', () => {
    const rows = derive({
      bots: [bot('bot_ada'), bot('bot_bob'), bot('bot_cara')],
      rooms: [dm('dm_ada', 'bot_ada'), dm('dm_bob', 'bot_bob')],
      lastAtByRoomId: { dm_ada: '2026-11-30T09:00:00Z', dm_bob: '2026-11-30T11:00:00Z' },
    })
    expect(rows.map(row => row.bot.id)).toEqual(['bot_bob', 'bot_ada', 'bot_cara'])
  })

  it('filters case-insensitively on name or handle', () => {
    const rows = derive({ bots: [bot('bot_ada'), bot('bot_bob')], query: 'AD' })
    expect(rows.map(row => row.bot.id)).toEqual(['bot_ada'])
  })

  it('falls back to the bot’s own presence when its room is available', () => {
    const rows = derive({
      bots: [bot('bot_ada', { presence: 'paused' })], rooms: [dm('dm_ada', 'bot_ada')],
      statusByRoomId: { dm_ada: 'available' },
    })
    expect(rows[0]?.subtitle).toBe('Paused')
  })

  it('does not show a stale needs-you presence once the room has no live card', () => {
    const rows = derive({
      bots: [bot('bot_ada', { presence: 'needs_you' })], rooms: [dm('dm_ada', 'bot_ada')],
      statusByRoomId: { dm_ada: 'available' }, routineByBotId: { bot_ada: 'Weekdays at 7:30 AM' },
    })
    expect(rows[0]?.subtitle).toBe('Weekdays at 7:30 AM')
  })
})
