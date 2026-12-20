import { describe, expect, it } from 'vitest'
import { ALL_FEATURES_ON, parseFeatures } from '@/ui/shell/features'

describe('parseFeatures', () => {
  it('reads enabled false as off', () => {
    expect(parseFeatures({ object: 'agentry.features', data: { bots: { enabled: false } } })).toEqual({ bots: false, chat: true })
  })
  it('reads enabled true as on', () => {
    expect(parseFeatures({ data: { bots: { enabled: true } } })).toEqual({ bots: true, chat: true })
  })
  it.each([[{}], [null], ['<html>'], [{ data: null }], [{ data: {} }], [{ data: { bots: null } }], [{ data: { bots: { enabled: 'no' } } }], [undefined]])('treats %j as all on', (body) => {
    expect(parseFeatures(body)).toEqual(ALL_FEATURES_ON)
  })
})

describe('the scope a person chose to show', () => {
  it('leaves out chats or bots in the UI and reads anything else as both', async () => {
    const { applyUiScope, parseUiScope } = await import('@/features/parse')
    expect(applyUiScope(ALL_FEATURES_ON, parseUiScope('bots'))).toEqual({ bots: true, chat: false })
    expect(applyUiScope(ALL_FEATURES_ON, parseUiScope('chat'))).toEqual({ bots: false, chat: true })
    expect(applyUiScope({ bots: false, chat: true }, parseUiScope('bots'))).toEqual({ bots: false, chat: true })
    expect(parseUiScope('nonsense')).toBe('both')
  })
})
