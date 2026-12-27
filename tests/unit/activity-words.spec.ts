import { describe, expect, it } from 'vitest'
import { activityWords, toolWords } from '@/chat/activity-words'

describe('activity words', () => {
  it('says what a tool does without its name or arguments', () => {
    expect(toolWords('cua_run_code')).toBe('Using the screen')
    expect(toolWords('browser_type')).toBe('Using the screen')
    expect(toolWords('web_search')).toBe('Searching the web')
    expect(toolWords('exec_command')).toBe('Running a command')
    expect(toolWords('ask_user_question')).toBe('Waiting for your answer')
    expect(toolWords('something_new')).toBe('Working')
  })

  it('reads thinking before any tool', () => {
    expect(activityWords(undefined)).toBe('Thinking…')
    expect(activityWords({ kind: 'tool', id: 't', callId: 't', name: 'read_file', args: {}, status: 'running' })).toBe('Reading a file…')
  })
})

describe('a typed answer to a question card', () => {
  it('answers with the typed words', async () => {
    const { typedAnswer } = await import('@/ui/chat/QuestionCard')
    const action = { type: 'approval', id: 'q1', kind: 'user_question', prompt: 'Which?', options: ['A', 'B'] } as never
    expect(typedAnswer(action, 'the second one')).toEqual({ decision: 'answer', payload: { selected: [], custom: 'the second one' } })
  })
})
