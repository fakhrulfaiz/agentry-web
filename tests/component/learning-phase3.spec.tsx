// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LearningSection } from '@/ui/agents/LearningSection'
import { lineDiff } from '@/ui/agents/line-diff'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const SKILL = `skill_${'b'.repeat(32)}`
const OLD = `skill_${'d'.repeat(32)}`
const now = Math.floor(Date.now() / 1000)
const skill = (over: Record<string, unknown> = {}) => ({
  id: SKILL, name: 'weekly-report', description: 'Friday report.', body: 'a\nb', status: 'active', source_session_id: null, used_count: 2,
  pending_patch: { body: 'a\nc', reason: 'Add the channel.', created_at: now }, locked: false, pinned: false, lifecycle: 'active', last_used_at: now, created_at: now, updated_at: now, ...over,
})
const base = (skills: unknown[], extra: Record<string, unknown> = {}) => ({
  object: 'agent.learning', agent_id: 'agent_1', settings: { enabled: true, memory: true, auto_approve: false }, notes: [], skills, archived: [], curator: { last_run_at: null, proposals: 0 }, ...extra,
})

function setup(learning: unknown) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/learning/usage')) return Response.json({ object: 'agent.learning.usage', month: '2026-11', reviews_today: 4, reviews: 9, tokens: 1500, limits: { reviews_per_day: 20, review_tokens_per_month: 100000 }, agents: [] })
    if (u.includes('/learning/activity')) return Response.json({ object: 'agent.learning.activity', agent_id: 'agent_1', data: [
      { at: new Date().toISOString(), session_id: 's1', outcome: 'decision', decision: { kind: 'none', reason: 'already in the skill' }, proposals: 0, tools: [], input_tokens: 100, output_tokens: 20, duration_ms: 1500 },
    ] })
    if (u.endsWith('/versions')) return Response.json({ object: 'list', data: [
      { id: 'v1', version: 1, body: 'a', description: 'd', source: 'learned', created_at: now },
      { id: 'v2', version: 2, body: 'a\nb', description: 'd', source: 'edited', created_at: now },
    ] })
    if (u.endsWith('/learning/learn')) return Response.json({ object: 'agent.learning.learn', agent_id: 'agent_1', session_id: 'sess_9' }, { status: 202 })
    if (init?.method && init.method !== 'GET') return Response.json({ id: 'x' })
    return Response.json(learning)
  })
  vi.stubGlobal('fetch', fetchMock)
  render(<LearningSection agentId="agent_1" value={{ enabled: true, memory: true, auto_approve: false }} onChange={vi.fn()} />)
  const calls = () => fetchMock.mock.calls.map(([u, i]) => `${i?.method ?? 'GET'} ${String(u).replace('/api/agentry', '')}`)
  const bodyOf = (match: string) => JSON.parse(String(fetchMock.mock.calls.find(([u]) => String(u).endsWith(match))?.[1]?.body ?? '{}'))
  return { calls, bodyOf }
}

describe('lineDiff', () => {
  it('marks removed and added lines', () => {
    expect(lineDiff('a\nb', 'a\nc')).toEqual([{ kind: 'same', text: 'a' }, { kind: 'del', text: 'b' }, { kind: 'add', text: 'c' }])
  })
})

describe('Learning: Phase 3', () => {
  it('opens the Activity list and shows what a review decided and why', async () => {
    const user = userEvent.setup()
    const { calls } = setup(base([]))
    await user.click(await screen.findByText('Activity'))
    expect(await screen.findByText('Learned nothing: already in the skill')).toBeInTheDocument()
    expect(calls()).toContain('GET /agents/agent_1/learning/activity?limit=20')
  })

  it('shows usage and approves a proposed change, and rejects one', async () => {
    const user = userEvent.setup()
    const { calls } = setup(base([skill()]))
    expect(await screen.findByText(/Reviews today: 4 of 20/)).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Review change to weekly-report' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Add the channel.')).toBeInTheDocument()
    expect(within(dialog).getAllByText('c').length).toBeGreaterThan(0)
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(calls()).toContain(`POST /agents/agent_1/learning/skills/${SKILL}/patch/approve`))
    await user.click(await screen.findByRole('button', { name: 'Review change to weekly-report' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(calls()).toContain(`DELETE /agents/agent_1/learning/skills/${SKILL}/patch`))
  })

  it('disables patch approval while the skill is locked', async () => {
    const user = userEvent.setup()
    setup(base([skill({ locked: true })]))
    await user.click(await screen.findByRole('button', { name: 'Review change to weekly-report' }))
    expect(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Approve' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('rolls back only after confirming, and toggles lock and pin', async () => {
    const user = userEvent.setup()
    const { calls, bodyOf } = setup(base([skill({ pending_patch: undefined })]))
    await user.click(await screen.findByRole('button', { name: 'Lock weekly-report' }))
    await waitFor(() => expect(bodyOf(`/skills/${SKILL}`)).toEqual({ locked: true }))
    await user.click(screen.getByRole('button', { name: 'Pin weekly-report' }))
    await waitFor(() => expect(calls()).toContain(`PATCH /agents/agent_1/learning/skills/${SKILL}`))
    await user.click(screen.getByRole('button', { name: 'Versions of weekly-report' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(await within(dialog).findByRole('button', { name: 'Roll back to version 1' }))
    expect(calls()).not.toContain(`POST /agents/agent_1/learning/skills/${SKILL}/rollback`)
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Roll back' }))
    await waitFor(() => expect(bodyOf('/rollback')).toEqual({ version: 1 }))
  })

  it('restores an archived skill and shows stale and curator notes', async () => {
    const user = userEvent.setup()
    const { calls } = setup(base([skill({ pending_patch: undefined, lifecycle: 'stale' })], { archived: [skill({ id: OLD, name: 'old-standup', pending_patch: undefined, lifecycle: 'archived' })], curator: { last_run_at: now, proposals: 2 } }))
    expect(await screen.findByText('Stale')).toBeInTheDocument()
    expect(screen.getByText(/curator suggested merging/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Restore old-standup' }))
    await waitFor(() => expect(calls()).toContain(`POST /agents/agent_1/learning/skills/${OLD}/restore`))
  })

  it('learns from a source and links to the started chat', async () => {
    const user = userEvent.setup()
    const { bodyOf } = setup(base([]))
    await user.click(await screen.findByRole('button', { name: 'Learn from a URL or text' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByRole('textbox'), 'https://example.com/guide')
    await user.click(within(dialog).getByRole('button', { name: 'Start learning' }))
    await waitFor(() => expect(bodyOf('/learning/learn')).toEqual({ source: 'https://example.com/guide' }))
    expect(await within(dialog).findByRole('link', { name: 'Open chat' })).toHaveAttribute('href', '/c/sess_9')
  })
})
