// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyEvent, initialState } from '@/chat/reducer'
import { LearningNotices } from '@/ui/chat/LearningNotices'

afterEach(cleanup)

const event = (id: string, extra: object = {}) => ({
  event: { type: 'agent.session.learning.proposed' as const, event_id: id, session_id: 's1', agent_id: 'agent_1', kind: 'skill' as const, name: 'inbox-triage', preview: 'Sort new mail.', status: 'pending_review' as const, ...extra },
})

describe('learning proposals in a chat', () => {
  it('the reducer keeps each live proposal once and leaves the messages alone', () => {
    let s = applyEvent(initialState('s1'), event('e1'))
    s = applyEvent(s, event('e1'))
    s = applyEvent(s, event('e2', { kind: 'note', name: undefined, status: 'active' }))
    expect(s.learning.map((n) => n.id)).toEqual(['e1', 'e2'])
    expect(s.items).toEqual([])
  })

  it('shows what was learned, opens the review and can be dismissed', async () => {
    const user = userEvent.setup()
    const s = applyEvent(applyEvent(initialState('s1'), event('e1')), event('e2', { kind: 'note', name: undefined, status: 'active' }))
    const onReview = vi.fn()
    const onDismiss = vi.fn()
    render(<LearningNotices notices={s.learning} dismissed={new Set()} onDismiss={onDismiss} onReview={onReview} />)
    expect(screen.getByText('Learned a skill: inbox-triage. Waiting for your review.')).toBeInTheDocument()
    expect(screen.getByText('Learned a note. Saved.')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Review' })[0])
    expect(onReview).toHaveBeenCalledWith('agent_1')
    await user.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
    expect(onDismiss).toHaveBeenCalledWith('e1')
  })
})
