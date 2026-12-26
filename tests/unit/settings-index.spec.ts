import { describe, expect, it } from 'vitest'
import { filterSettingsPages, SETTINGS_PAGES, settingsHref, settingsPageId } from '@/ui/settings/settings-index'

const labels = (query: string) => filterSettingsPages(query).map(page => page.label)

describe('settings search', () => {
  it('lists every page for an empty query', () => {
    expect(labels('  ')).toEqual(SETTINGS_PAGES.map(page => page.label))
  })
  it('finds pages by label and synonyms', () => {
    expect(labels('password')).toEqual(['Vault'])
    expect(labels('telegram')).toEqual(['Channels'])
    expect(labels('langfuse')).toEqual(['Monitoring'])
    expect(labels('clean up')).toEqual(['Storage'])
    expect(labels('MCP')).toEqual(['Connectors & plugins'])
    expect(labels('vault')).toEqual(['Vault'])
  })
  it('returns nothing when nothing matches', () => {
    expect(labels('zzz')).toEqual([])
  })
})

describe('settings dialog address', () => {
  it('opens, switches and closes keeping other query values', () => {
    expect(settingsHref('/chat/s1', '?x=1', 'vault')).toBe('/chat/s1?x=1&settings=vault')
    expect(settingsHref('/chat/s1', '?x=1&settings=vault', null)).toBe('/chat/s1?x=1')
    expect(settingsHref('/', '', null)).toBe('/')
  })
  it('reads the page id, falling back to General', () => {
    expect(settingsPageId(null)).toBeNull()
    expect(settingsPageId('channels')).toBe('channels')
    expect(settingsPageId('nope')).toBe('general')
  })
})
