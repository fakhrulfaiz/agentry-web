import { describe, expect, it } from 'vitest'
import { inboxSections } from '@/ui/bots/inbox-items'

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
