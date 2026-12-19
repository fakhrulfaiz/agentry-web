import { describe, expect, it } from 'vitest'
import { firstParagraph, plainText } from '@/kanban/coding'

describe('the suggested Done summary', () => {
  it('keeps underscores and asterisks that are part of names and sums', () => {
    expect(firstParagraph('Fixed `get_user_by_id` and the 2 * 3 case in my_var_name.')).toBe('Fixed get_user_by_id and the 2 * 3 case in my_var_name.')
  })
  it('still drops paired marks, headings and links', () => {
    expect(plainText('## Done\n**All** _green_, see [the log](https://x.test)')).toBe('Done All green, see the log')
  })
})
