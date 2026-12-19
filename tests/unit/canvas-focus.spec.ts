import { expect, test } from 'vitest'
import { plainLine } from '@/ui/chat/CanvasFocus'

test('the reply preview is one line of plain words', () => {
  expect(plainLine('\n## Your **Monthly Budget** is [ready](https://x.test)\n| Category | Planned |\n')).toBe('Your Monthly Budget is ready')
})
