import { describe, expect, it } from 'vitest'
import { createMessage } from '@/artifacts/create'
import { CREATE_STYLES } from '@/artifacts/styles'

describe('createMessage', () => {
  it('slides: count, topic, then the style line with its brief', () => {
    const text = createMessage('slides', ' Cats ', 'warm', 8)
    const [first, second] = text.split('\n')
    expect(first).toBe('Make 8 slides about Cats. Show them in the canvas.')
    expect(second).toBe(`Style: Warm. ${CREATE_STYLES.find((s) => s.id === 'warm')!.brief} Link the fonts from Google Fonts; do not download or test them.`)
  })
  it('slides default to 5; website has no count; unknown style falls back to the first', () => {
    expect(createMessage('slides', 'x', 'minimal')).toContain('Make 5 slides about x. Show them in the canvas.')
    expect(createMessage("website", "a bakery", "nope")).toMatch(/^Build a one-page website for a bakery\. Show it in the canvas\.\nStyle: Minimal\. /)
  })
})
