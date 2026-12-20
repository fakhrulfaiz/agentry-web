import { describe, expect, it } from 'vitest'
import { computerChoices, kindHere } from '@/ui/bots/computer'

const look = (places: { here: boolean; sandboxes: boolean }) => computerChoices(places).map((c) => `${c.title}${c.needsSandbox ? ' (off)' : ''}`)

describe('what a bot can work on', () => {
  it('on your own machine: this computer first; what needs a sandbox is off until one is connected', () => {
    expect(look({ here: true, sandboxes: false })).toEqual(['This computer', 'A folder you choose', 'Shared computer (off)', 'Its own computer (off)', 'A desktop it can use (off)'])
    expect(look({ here: true, sandboxes: true })).toEqual(['This computer', 'A sandbox or folder you choose', 'Shared computer', 'Its own computer', 'A desktop it can use'])
    expect(look({ here: false, sandboxes: true })).toEqual(['Shared computer', 'Its own computer', 'A desktop it can use', 'A sandbox you choose', 'This server, no sandbox'])
  })
  it('a sandbox kind runs on this computer while there is no sandbox service', () => {
    expect(kindHere('shared', { here: true, sandboxes: false })).toBe('server')
    expect(kindHere('shared', { here: true, sandboxes: true })).toBe('shared')
    expect(kindHere('sandbox', { here: true, sandboxes: false })).toBe('sandbox')
  })
})
