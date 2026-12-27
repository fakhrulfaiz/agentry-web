import { describe, expect, it } from 'vitest'
import { BOT_MASCOT_BODIES, BOT_MASCOT_FACES } from '@/ui/bots/BotAvatar'
import { BODIES, FACES } from '@/ui/bots/mascot-shapes'

describe('mascot shapes', () => {
  it('draws every body and face a person can pick, each body as one closed outline', () => {
    for (const { id } of BOT_MASCOT_BODIES) expect(BODIES[id].d, id).toMatch(/^M[^MmZz]+Z$/)
    for (const { id } of BOT_MASCOT_FACES) expect(FACES[id], id).toBeDefined()
    expect(new Set(BOT_MASCOT_BODIES.map((b) => b.id)).size).toBe(Object.keys(BODIES).length)
  })
})
