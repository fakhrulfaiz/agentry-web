import { describe, expect, it } from 'vitest'
import { foundHref, marked, matching, type CommandItem } from '@/ui/shell/command-items'

const item = (label: string, words?: string[]): CommandItem => ({ id: label, label, auxiliaryData: { group: 'Pages', ...(words === undefined ? {} : { words }) } })

describe('the Ctrl+K menu', () => {
  it('finds by the start of words, names before other words, accents ignored', () => {
    const items = [item('Storage', ['disk']), item('Models', ['store']), item('Café plan'), item('App Store')]
    expect(matching(items, 'sto').map((i) => i.label)).toEqual(['Storage', 'App Store', 'Models'])
    expect(matching(items, 'cafe').map((i) => i.label)).toEqual(['Café plan'])
    expect(matching(items, 'tore')).toEqual([])
    expect(matching(items, '  ')).toEqual([])
  })

  it('opens a bot\'s chat in Bot mode', () => {
    expect(foundHref({ session_id: 's 1', bot_id: null, room_id: null })).toBe('/c/s%201')
    expect(foundHref({ session_id: 's1', bot_id: 'wren', room_id: 'r1' })).toBe('/bots/wren?chat=r1')
  })

  it('marks the words that match and keeps the text whole', () => {
    const parts = marked('The Budget for budgets', 'budget')
    expect(parts.filter((p) => p.isMatch).map((p) => p.text)).toEqual(['Budget', 'budget'])
    expect(parts.map((p) => p.text).join('')).toBe('The Budget for budgets')
    const inside = (text: string, query: string) => marked(text, query).filter((p) => p.isMatch).map((p) => p.text)
    expect(inside('A papaya at the Café', 'apay (cafe)')).toEqual(['apay', 'Café'])
    expect(inside('demo data, data of the demo', '"demo data"')).toEqual(['demo data'])
  })
})
