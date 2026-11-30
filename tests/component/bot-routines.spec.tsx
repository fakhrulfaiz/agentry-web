// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentSchedule } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  listSessions: vi.fn(),
  listSchedules: vi.fn(),
  runSchedule: vi.fn(),
  pauseSchedule: vi.fn(),
  resumeSchedule: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { BotRoutines } = await import('@/ui/bots/BotRoutines')

const ACTIVE: AgentSchedule = {
  id: 'sched_1',
  object: 'agent.schedule',
  title: 'Morning brief',
  prompt: 'Summarise the inbox',
  timing: { kind: 'daily', daily: { time: '09:00:00.000', time_zone: 'UTC' } },
  status: 'active',
  next_run_at: '2026-12-01T09:00:00.000Z',
  created_at: '2026-11-30T00:00:00.000Z',
  updated_at: '2026-11-30T00:00:00.000Z',
  revision: 'rev_1',
  session_id: 'sess_schedule_1',
  running: false,
  last_run: null,
}

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [{ id: ACTIVE.session_id }] })
  apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [ACTIVE] })
  apiMock.runSchedule.mockResolvedValue({ ...ACTIVE, running: true })
  apiMock.pauseSchedule.mockResolvedValue({ ...ACTIVE, status: 'paused', next_run_at: null })
  apiMock.resumeSchedule.mockResolvedValue(ACTIVE)
})
afterEach(() => cleanup())

describe('bot routines', () => {
  it('shows the next occurrence and runs the routine now', async () => {
    const user = userEvent.setup()
    render(<BotRoutines botId="bot_ada" />)

    expect(await screen.findByText(new Date(ACTIVE.next_run_at!).toLocaleString())).toBeInTheDocument()
    expect(apiMock.listSessions).toHaveBeenCalledWith({ metadata: { bot_id: 'bot_ada', schedule: 'true' }, limit: 100 })

    await user.click(screen.getByRole('button', { name: 'Run now' }))
    await waitFor(() => expect(apiMock.runSchedule).toHaveBeenCalledWith(ACTIVE.id))
  })

  it('pauses and resumes a routine', async () => {
    const user = userEvent.setup()
    render(<BotRoutines botId="bot_ada" />)

    await user.click(await screen.findByRole('button', { name: 'Pause' }))
    await waitFor(() => expect(apiMock.pauseSchedule).toHaveBeenCalledWith(ACTIVE.id))
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeInTheDocument()

    apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [{ ...ACTIVE, status: 'paused', next_run_at: null }] })
    await user.click(screen.getByRole('button', { name: 'Resume' }))
    await waitFor(() => expect(apiMock.resumeSchedule).toHaveBeenCalledWith(ACTIVE.id))
  })

  it('says when the bot has no routines', async () => {
    apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [] })
    render(<BotRoutines botId="bot_ada" />)
    expect(await screen.findByText('No routines yet.')).toBeInTheDocument()
  })

  it('keeps the routine list readable inside the settings dialog', async () => {
    render(<BotRoutines botId="bot_ada" />)
    const group = await screen.findByRole('group', { name: 'Routines' })
    expect(within(group).getByText('Morning brief')).toBeInTheDocument()
  })
})
