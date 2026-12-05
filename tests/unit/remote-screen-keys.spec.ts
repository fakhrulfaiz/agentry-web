import { describe, expect, it } from 'vitest'
import { chunkText, isDrag, keyInput } from '@/ui/shared/RemoteScreen'

const k = (key: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean }> = {}) =>
  keyInput({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods })

describe('keyInput (desktop take-over)', () => {
  it('sends letters as text and named keys and chords as xdotool keys', () => {
    expect(k('A', { shiftKey: true })).toEqual({ type: 'type', text: 'A' })
    expect(k('Enter')).toEqual({ type: 'key', key: 'Return' })
    expect(k('l', { ctrlKey: true })).toEqual({ type: 'key', key: 'ctrl+l' })
    expect(k('Tab', { shiftKey: true })).toEqual({ type: 'key', key: 'shift+Tab' })
    expect(k('Shift', { shiftKey: true })).toBeNull()
  })
})

describe('paste and drag helpers', () => {
  it('chunks pasted text at 1000 characters and tells a drag from a click', () => {
    expect(chunkText('a'.repeat(2500)).map((c) => c.length)).toEqual([1000, 1000, 500])
    expect(isDrag({ x: 10, y: 10 }, { x: 13, y: 12 })).toBe(false)
    expect(isDrag({ x: 10, y: 10 }, { x: 10, y: 16 })).toBe(true)
  })
})
