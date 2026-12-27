import { describe, expect, it } from 'vitest'
import type { OAIAgent } from '@/api/types'
import { assigneeOptions, firstParagraph, plainText } from '@/kanban/coding'

describe('the suggested Done summary', () => {
  it('keeps underscores and asterisks that are part of names and sums', () => {
    expect(firstParagraph('Fixed `get_user_by_id` and the 2 * 3 case in my_var_name.')).toBe('Fixed get_user_by_id and the 2 * 3 case in my_var_name.')
  })
  it('still drops paired marks, headings and links', () => {
    expect(plainText('## Done\n**All** _green_, see [the log](https://x.test)')).toBe('Done All green, see the log')
  })
})

describe('who can take a card', () => {
  it('leaves out an agent that runs outside Agentry, unless the card already has it', () => {
    const agents = [{ id: 'a', name: 'Plain' }, { id: 'b', name: 'Outside', runs_on: 'dock/echo' }] as OAIAgent[]
    expect(JSON.stringify(assigneeOptions(agents, [], ''))).not.toContain('Outside')
    expect(JSON.stringify(assigneeOptions(agents, [], 'b'))).toContain('Outside')
  })
})
