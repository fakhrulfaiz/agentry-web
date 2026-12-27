// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/bots',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const apiMock = vi.hoisted(() => ({
  listBots: vi.fn(), listRooms: vi.fn(), listRoomMessages: vi.fn(), getSession: vi.fn(), listSessions: vi.fn(),
  listSchedules: vi.fn(), listBotComputers: vi.fn(), listBotDepartments: vi.fn(), listProblems: vi.fn(), retryProblem: vi.fn(), dismissProblem: vi.fn(), snoozed: vi.fn(), snooze: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { InboxBody } = await import('@/ui/bots/InboxPanel')
const { forgetSnoozes } = await import('@/inbox/snoozes')
const { resetBotRosterCache } = await import('@/ui/bots/use-bot-roster')

const now = Math.floor(Date.now() / 1000)
const session = (id: string, status: string, title: string) => ({ id, status, last_active_at: now, metadata: { title }, agent: { id: 'agent_w', name: 'Writer' } })

beforeEach(() => {
  resetBotRosterCache()
  forgetSnoozes()
  window.localStorage.clear()
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listBots.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listRooms.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listBotComputers.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listBotDepartments.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [session('s1', 'in_progress', 'Draft the report'), session('s2', 'idle', 'Old chat')] })
  apiMock.listProblems.mockResolvedValue({
    object: 'list',
    data: [{ id: 'prob_1', kind: 'turn_failed', created_at: '2026-12-05T00:00:00Z', title: 'Coder’s turn failed: model provider returned 503', detail: null, session_id: 's9', agent_id: null, bot_id: null, task_id: null, actions: ['retry', 'open', 'dismiss'] }],
  })
  apiMock.retryProblem.mockResolvedValue(undefined)
  apiMock.snoozed.mockResolvedValue([])
})
afterEach(cleanup)

describe('Inbox filters', () => {
  it('switches the rows with the filter, shows counts, and Retry calls the API', async () => {
    const user = userEvent.setup()
    render(<InboxBody />)
    expect(await screen.findByText('Coder’s turn failed: model provider returned 503')).toBeInTheDocument()
    expect(screen.getByText('Draft the report')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Problems 1' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Working 1' }))
    expect(screen.getByText('Draft the report')).toBeInTheDocument()
    expect(screen.queryByText('Coder’s turn failed: model provider returned 503')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Scheduled' }))
    expect(screen.getAllByText('No scheduled results yet.').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Problems 1' }))
    await user.click(await screen.findByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(apiMock.retryProblem).toHaveBeenCalledWith('prob_1'))
  })

  it('snoozes a finished chat without opening it, and wakes it', async () => {
    const user = userEvent.setup()
    apiMock.snooze.mockImplementation(async (id: string, until: string | null, mark: string) => {
      const list = until === null ? [] : [{ id, until, mark }]
      apiMock.snoozed.mockResolvedValue(list)
      return list
    })
    render(<InboxBody />)
    await user.click(await screen.findByRole('button', { name: 'Snooze Old chat' }))
    await user.click(await screen.findByRole('menuitem', { name: /Tomorrow morning/ }))
    await waitFor(() => expect(screen.queryByText('Old chat')).not.toBeInTheDocument())
    expect(apiMock.snooze).toHaveBeenCalledWith('f:s2', expect.stringMatching(/Z$/), expect.stringMatching(/Z$/))
    await user.click(screen.getByRole('button', { name: /^Snoozed/ }))
    await user.click(await screen.findByRole('button', { name: /^Wake Old chat/ }))
    await waitFor(() => expect(apiMock.snooze).toHaveBeenLastCalledWith('f:s2', null, expect.any(String)))
  })
})
