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
const open = (notes: unknown[]) => {
  getLearning.mockResolvedValue({ object: 'agent.learning', agent_id: 'a', settings, notes, skills: [] })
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

  it('opens on what waits for review when something does', async () => {
    open([note('new fact', { status: 'pending_review' })])
    expect(await screen.findByText('new fact')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument()
  })
})
