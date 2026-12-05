import { describe, expect, it } from 'vitest'
import { plainText } from '@/chat/plain-text'

describe('plainText', () => {
  it('drops emphasis, code, headings, bullets and link syntax', () => {
    expect(plainText('**Done** with _the_ `build`')).toBe('Done with the build')
    expect(plainText('## Plan\n- one\n- [two](https://x.test)\n1. ![chart](a.png)')).toBe('Plan one two chart')
    expect(plainText('Saved to `/home/me/sess_1/out.txt`')).toBe('Saved to /home/me/sess_1/out.txt')
  })
  it('keeps code fence contents without the fences, even unclosed', () => {
    expect(plainText('Ran:\n```sh\nls -la\n```\nok')).toBe('Ran: ls -la ok')
    expect(plainText('**Mid-turn `/home/x')).toBe('Mid-turn /home/x')
  })
  it('keeps snake_case and star math alone', () => {
    expect(plainText('set my_var_name to 2 * 3 * 4')).toBe('set my_var_name to 2 * 3 * 4')
  })
})
