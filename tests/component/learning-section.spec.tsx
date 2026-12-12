// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LearningSection, NO_LEARNING } from '@/ui/agents/LearningSection'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const NOTE = `note_${'a'.repeat(32)}`
const SKILL = `skill_${'b'.repeat(32)}`
const now = Math.floor(Date.now() / 1000)
const learning = {
  object: 'agent.learning', agent_id: 'agent_1', settings: { enabled: true, memory: true, auto_approve: false },
  notes: [
    { id: NOTE, kind: 'user', content: 'You read newsletters on Fridays.', status: 'pending_review', source_session_id: null, created_at: now, updated_at: now },
    { id: `note_${'c'.repeat(32)}`, kind: 'work', content: 'Invoices carry the Gmail label Invoices.', status: 'active', source_session_id: null, created_at: now, updated_at: now },
  ],
  skills: [
    { id: SKILL, name: 'inbox-triage', description: 'Sort new mail.', body: '# Triage', status: 'pending_review', source_session_id: null, used_count: 0, created_at: now, updated_at: now },
  ],
}

function setup() {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') return Response.json({ id: 'x', deleted: true })
    if (init?.method === 'POST' || init?.method === 'PATCH') return Response.json({ id: 'x' })
    return Response.json(learning)
  })
  vi.stubGlobal('fetch', fetchMock)
  const onChange = vi.fn()
  const onPending = vi.fn()
  render(<LearningSection agentId="agent_1" value={{ enabled: true, memory: true, auto_approve: false }} onChange={onChange} onPending={onPending} />)
  const calls = () => fetchMock.mock.calls.map(([u, i]) => `${i?.method ?? 'GET'} ${String(u).replace('/api/agentry', '')}`)
  return { onChange, onPending, calls }
}

describe('LearningSection', () => {
  it('lists what waits, reports the count, and approves, rejects and forgets through the API', async () => {
    const user = userEvent.setup()
    const { onPending, calls } = setup()
    expect(await screen.findByText('inbox-triage')).toBeInTheDocument()
    expect(screen.getByText('You read newsletters on Fridays.')).toBeInTheDocument()
    await waitFor(() => expect(onPending).toHaveBeenCalledWith(2))

    await user.click(screen.getAllByRole('button', { name: 'Approve' })[0])
    await waitFor(() => expect(calls()).toContain(`POST /agents/agent_1/learning/skills/${SKILL}/approve`))
    await user.click(screen.getByRole('button', { name: 'Reject note' }))
    await waitFor(() => expect(calls()).toContain(`DELETE /agents/agent_1/learning/notes/${NOTE}`))
    await user.click(screen.getByRole('button', { name: 'Forget note' }))
    await waitFor(() => expect(calls()).toContain(`DELETE /agents/agent_1/learning/notes/note_${'c'.repeat(32)}`))
  })

  it('forgets everything only after confirming', async () => {
    const user = userEvent.setup()
    const { calls } = setup()
    await user.click(await screen.findByRole('button', { name: 'Forget everything' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(calls()).not.toContain('DELETE /agents/agent_1/learning')
    await user.click(within(dialog).getByRole('button', { name: 'Forget everything' }))
    await waitFor(() => expect(calls()).toContain('DELETE /agents/agent_1/learning'))
  })

  it('shows only the switches for an agent that is not saved yet', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<LearningSection value={NO_LEARNING} onChange={onChange} />)
    expect(screen.queryByText('To review')).not.toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: /Learn from chats/ }))
    expect(onChange).toHaveBeenCalledWith({ enabled: true, memory: false, auto_approve: false })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
