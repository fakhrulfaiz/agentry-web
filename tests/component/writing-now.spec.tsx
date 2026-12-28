// @vitest-environment jsdom
/** What an agent such as Claude Code writes before that is a saved step, and its to-do list with ticks. */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { OAISessionEvent } from '@/api/types'
import { applyEvent, initialState, type MessageView } from '@/chat/reducer'
import { deriveTodos } from '@/chat/todos'
import { TodoTicks } from '@/ui/chat/ChatOverview'
import { WritingNow } from '@/ui/chat/WritingNow'

afterEach(cleanup)
const writing = (text: string, doing?: unknown) => ({ event: { type: 'agent.session.writing', event_id: 'e', session_id: 's', text, ...(doing ? { doing } : {}) } as OAISessionEvent })
const delta = { event: { type: 'agent.session.turn.output_text.delta', event_id: 'd', item_id: 'a', output_index: 0, content_index: 0, session_id: 's', turn_id: 't', delta: 'All of it' } as OAISessionEvent }

describe('live words', () => {
  it('shows the newest words and the step, until the answer itself arrives', async () => {
    let state = applyEvent(applyEvent(initialState('s'), writing('I look')), writing('I look first.', { kind: 'tool', name: 'Write' }))
    render(<WritingNow writing={state.writing!} />)
    await waitFor(() => expect(screen.getByTestId('writing')).toHaveTextContent('I look first.'))
    expect(screen.getByText('Edit a file…')).toBeInTheDocument()
    state = applyEvent(state, delta)
    expect(state.writing).toBeUndefined()
    expect(applyEvent(applyEvent(state, writing('x')), writing('')).writing).toBeUndefined()
  })
})

describe('to-do list', () => {
  const call = (id: string, name: string, args: unknown, output?: string): MessageView => ({ kind: 'tool', id, callId: id, name, args, status: 'done', ...(output ? { output } : {}) })

  it('reads the lists of Claude Code, whole or call by call', () => {
    expect(deriveTodos([call('1', 'TodoWrite', { todos: [{ content: 'Plan', status: 'completed', activeForm: 'Planning' }] })])).toEqual([{ content: 'Plan', status: 'completed' }])
    const list = deriveTodos([
      call('1', 'TaskCreate', { subject: 'Read' }, 'Task #1 created successfully: Read'),
      call('2', 'TaskCreate', JSON.stringify({ subject: 'Write' }), 'Task #2 created successfully: Write'),
      call('3', 'TaskUpdate', { taskId: '1', status: 'completed' }),
      call('4', 'TaskUpdate', { taskId: '2', status: 'in_progress' }),
    ])
    expect(list).toEqual([{ content: 'Read', status: 'completed' }, { content: 'Write', status: 'in_progress' }])
    render(<TodoTicks todos={list} />)
    expect(screen.getAllByRole('listitem').map((row) => row.getAttribute('data-status'))).toEqual(['completed', 'in_progress'])
    expect(screen.getByRole('img', { name: 'Done' })).toBeInTheDocument()
  })
})
