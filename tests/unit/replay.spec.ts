import { describe, expect, it } from 'vitest'
import type { BotReplay, ReplayStep, RoomMessage } from '@/api/types'
import { clockText, currentStepIndex, pointerAt } from '@/preview/replay'
import { matchReplays } from '@/ui/bots/replay-match'

const steps: ReplayStep[] = [
  { t: 1, kind: 'open', text: 'Opened github.com/login' },
  { t: 5, kind: 'click', text: 'Clicked Sign in', x: 100, y: 200 },
  { t: 9, kind: 'type', text: 'Typed 12 characters' },
]

describe('replay helpers', () => {
  it('formats m:ss and finds the step now playing', () => {
    expect(clockText(134)).toBe('2:14')
    expect(currentStepIndex(steps, 0)).toBe(-1)
    expect(currentStepIndex(steps, 6)).toBe(1)
    expect(currentStepIndex(steps, 60)).toBe(2)
  })
  it('keeps the pointer at the latest click', () => {
    expect(pointerAt(steps, 3)).toBeUndefined()
    expect(pointerAt(steps, 10)).toMatchObject({ x: 100, y: 200, action: 'down' })
  })
})

const replay = (id: string, session: string, startedAt: number): BotReplay => ({ id, session_id: session, turn_id: `t_${id}`, started_at: startedAt, duration_seconds: 30, size_bytes: 1, title: id, steps_count: 1 })
const reply = (id: string, session: string, iso: string): RoomMessage => ({ id, object: 'room.message', room_id: 'r', author: { kind: 'bot', bot_id: 'b' }, role: 'assistant', text: 'ok', session_id: session, created_at: iso })

describe('matchReplays', () => {
  it('gives each recording to the first reply written after it started', () => {
    const lines = [reply('a', 's1', '2026-12-05T10:00:40.000Z'), reply('b', 's1', '2026-12-05T11:00:40.000Z'), reply('c', 's2', '2026-12-05T10:00:40.000Z')]
    const at = (iso: string) => Date.parse(iso) / 1000
    const map = matchReplays(lines, [replay('r1', 's1', at('2026-12-05T10:00:00.000Z')), replay('r2', 's1', at('2026-12-05T11:00:00.000Z'))])
    expect(map.get('a')?.id).toBe('r1')
    expect(map.get('b')?.id).toBe('r2')
    expect(map.has('c')).toBe(false)
  })
})
