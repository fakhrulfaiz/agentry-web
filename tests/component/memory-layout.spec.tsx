// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

const note = (id: string, over: object = {}) => ({ id, kind: 'user', content: id, status: 'active', source_session_id: null, created_at: 1, updated_at: 1, ...over })
const getLearning = vi.fn()
vi.mock('@/api/client', () => ({
  api: { getLearning: (id: string) => getLearning(id), learningUsage: async () => ({}), learningActivity: async () => ({ data: [] }) },
  ApiError: class extends Error {},
  isSignedOut: () => false,
}))

const { LearningSection } = await import('@/ui/agents/LearningSection')

afterEach(cleanup)

const settings = { enabled: true, memory: true, auto_approve: false }
const open = (notes: unknown[], over: object = {}) => {
  getLearning.mockResolvedValue({ object: 'agent.learning', agent_id: 'a', settings, notes, note_limits: { user: 20, work: 40 }, skills: [], ...over })
  render(<LearningSection layout="page" agentId="a" value={settings} onChange={vi.fn()} />)
}

describe('Memory page layout', () => {
  it('summarises both kinds of note and opens on the notes, with settings behind their tab', async () => {
    open([note('likes short answers'), note('uses pnpm', { kind: 'work' }), note('ships on fridays', { kind: 'work' })])
    expect(await screen.findByText('likes short answers')).toBeInTheDocument()
    expect(screen.getByText(/^1 note · updated/)).toBeInTheDocument()
    expect(screen.getByText(/^2 notes · updated/)).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: 'Learn from chats' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Settings' }))
    expect(screen.getByRole('switch', { name: 'Learn from chats' })).toBeInTheDocument()
    expect(screen.queryByText('likes short answers')).not.toBeInTheDocument()
  })

  it('says how full each kind is, and refuses a new note that does not fit', async () => {
    open([note('likes tea'), note('w'.repeat(36), { kind: 'work' }), note('waiting is not counted', { status: 'pending_review' })])
    expect(await screen.findByText('9 of 20 characters')).toBeInTheDocument()
    expect(screen.getByText('36 of 40 characters · almost full')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Notes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add a note' }))
    const field = screen.getByRole('textbox', { name: /Note/ })
    await userEvent.type(field, 'likes milk')
    expect(screen.getByText('19 of 20 characters')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save note' })).not.toHaveAttribute('aria-disabled', 'true')
    await userEvent.type(field, ' too')
    expect(screen.getByRole('button', { name: 'Save note' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('says when learning fails, and why', async () => {
    open([], { trouble: { failures: 12, since: 1_797_120_000, last: 1_798_300_000, reason: 'the reviewer model reported an error: 401 no key' } })
    expect(await screen.findByText('Learning fails: 12 tries in a row')).toBeInTheDocument()
    expect(screen.getByText(/ago\. The model reported an error: 401 no key\.$/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Model for learning' })).toBeInTheDocument()
  })

  it('opens on what waits for review when something does', async () => {
    open([note('new fact', { status: 'pending_review' })])
    expect(await screen.findByText('new fact')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument()
  })
})
