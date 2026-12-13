// @vitest-environment jsdom
import '../helpers/dom'
import { afterEach, describe, expect, it } from 'vitest'
import { isTypingTarget } from '@/ui/bots/office/keys'

afterEach(() => { document.body.innerHTML = '' })

describe('office keys', () => {
  it('belong to an open card drawer or dialog, wherever the focus is', () => {
    expect(isTypingTarget(document.body)).toBe(false)
    document.body.innerHTML = '<dialog open><button>Close</button></dialog>'
    expect(isTypingTarget(document.querySelector('button'))).toBe(true)
    expect(isTypingTarget(document.body)).toBe(true)
  })
})
