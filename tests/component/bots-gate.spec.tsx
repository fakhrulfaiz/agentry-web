import { describe, expect, it, vi } from 'vitest'

const features = vi.hoisted(() => ({ bots: true }))
vi.mock('@/server/features', () => ({ loadFeatures: async () => ({ bots: features.bots, chat: true }) }))

const { default: BotsLayout } = await import('../../app/(app)/bots/layout')

describe('bots layout', () => {
  it('renders its children when bots is on', async () => {
    features.bots = true
    const out = await BotsLayout({ children: 'page' })
    expect(out).toBe('page')
  })

  it('throws the not-found signal when bots is off', async () => {
    features.bots = false
    await expect(BotsLayout({ children: 'page' })).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
  })
})
