import { describe, expect, it } from 'vitest'
import { officeActivity } from '@/ui/bots/office/office-activity'

const row = (id: string, status: string) => ({ bot: { id }, status }) as never

describe('office activity', () => {
  const activity = officeActivity({
    rows: [row('ada', 'needs you'), row('bo', 'working'), row('cy', 'available')],
    rooms: [{ id: 'r2', kind: 'dm', member_bot_ids: ['bo'], updated_at: '1' }] as never,
    statusByRoomId: { r2: 'working' },
    lastTextByRoomId: { r2: 'Make the **weekly** report' },
    needs: [{ botId: 'ada', prompt: 'Run rm?', href: '/bots/ada?chat=r1' }] as never,
    computers: [
      { bot_id: 'bo', kind: 'desktop', state: 'ready', environment_id: 'env_1' },
      { bot_id: 'cy', kind: 'own', state: 'asleep', environment_id: 'env_2' },
    ] as never,
  })

  it('calls you to the chat that needs you', () => {
    expect(activity.get('ada')).toMatchObject({ bubble: 'Needs you: Run rm?', isCalling: true, href: '/bots/ada?chat=r1' })
  })

  it('shows the work and the live screen of a working desktop bot', () => {
    expect(activity.get('bo')).toMatchObject({
      bubble: 'Make the weekly report',
      screen: { environmentId: 'env_1', isLive: true },
      computerNote: null,
    })
  })

  it('names the Kanban card of a bot whose chat is quiet', () => {
    const quiet = officeActivity({
      rows: [row('di', 'working')], rooms: [], statusByRoomId: {}, lastTextByRoomId: {}, needs: [], computers: [],
      cardByBotId: new Map([['di', 'Write the launch post']]),
    })
    expect(quiet.get('di')?.bubble).toBe('Write the launch post')
  })

  it('says when an idle bot’s computer is asleep', () => {
    expect(activity.get('cy')).toMatchObject({ bubble: null, screen: null, computerNote: 'Asleep, wakes on the next message' })
  })
})
