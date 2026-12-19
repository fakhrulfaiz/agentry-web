import { describe, expect, it } from 'vitest'
import { ALL_FEATURES_ON, parseFeatures } from '@/ui/shell/features'

describe('parseFeatures', () => {
  it('reads enabled false as off', () => {
    expect(parseFeatures({ object: 'agentry.features', data: { bots: { enabled: false } } })).toEqual({ bots: false })
  })
  it('reads enabled true as on', () => {
    expect(parseFeatures({ data: { bots: { enabled: true } } })).toEqual({ bots: true })
  })
  it.each([[{}], [null], ['<html>'], [{ data: null }], [{ data: {} }], [{ data: { bots: null } }], [{ data: { bots: { enabled: 'no' } } }], [undefined]])('treats %j as all on', (body) => {
    expect(parseFeatures(body)).toEqual(ALL_FEATURES_ON)
  })
})
