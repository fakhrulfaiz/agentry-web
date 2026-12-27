import { describe, expect, it } from 'vitest'
import { applyFrom, buildInbox, FROM_ANYONE, inboxCounts, inboxSections } from '@/ui/bots/inbox-items'

const bot = (id: string) => ({ id, name: id, handle: id, presence: 'available', description: null }) as never
const room = (id: string, botId: string) => ({ id, kind: 'dm', member_bot_ids: [botId] }) as never

describe('inbox sections', () => {
  it('separates working chats from recent ones, newest first, without repeating what needs an answer', () => {
    const sections = inboxSections({
      bots: [bot('ada'), bot('bob'), bot('cara'), bot('dan'), bot('eve')],
      rooms: [room('r-ada', 'ada'), room('r-bob', 'bob'), room('r-cara', 'cara'), room('r-dan', 'dan')],
      statusByRoomId: { 'r-ada': 'working', 'r-bob': 'available', 'r-cara': 'needs you', 'r-dan': 'available' },
      lastAtByRoomId: { 'r-ada': '2026-11-30T01:00:00Z', 'r-bob': '2026-11-30T02:00:00Z', 'r-dan': '2026-11-30T03:00:00Z' },
      routineByBotId: {},
      needs: [{ roomId: 'r-cara' } as never],
    })
    expect(sections.working.map((item) => item.href)).toEqual(['/bots/ada'])
    expect(sections.recent.map((item) => item.href)).toEqual(['/bots/dan', '/bots/bob'])
  })
})

describe('snoozed rows', () => {
  const now = new Date('2026-12-27T10:00:00Z')
  const chat = (minute: number) => ({ id: 's1', status: 'idle', last_active_at: Date.UTC(2026, 11, 27, 9, minute) / 1000, metadata: { title: 'Report' }, agent: { name: 'Writer' } }) as never
  const roster = { bots: [], rooms: [], statusByRoomId: {}, lastAtByRoomId: {}, routineByBotId: {}, needs: [] }
  const counts = (minute: number, until: string) => inboxCounts(applyFrom(buildInbox({ roster, problems: [], sessions: [chat(minute)], schedules: [], snoozes: [{ id: 'f:s1', until, mark: '2026-12-27T09:00:00.000Z' }], now }), [], FROM_ANYONE))
  it('leaves the list until its time, and comes back sooner when something new happens', () => {
    expect(counts(0, '2026-12-27T12:00:00Z')).toMatchObject({ all: 0, finished: 0, snoozed: 1 })
    expect(counts(0, '2026-12-27T09:30:00Z')).toMatchObject({ all: 1, finished: 1, snoozed: 0 })
    expect(counts(5, '2026-12-27T12:00:00Z')).toMatchObject({ all: 1, finished: 1, snoozed: 0 })
  })
})
