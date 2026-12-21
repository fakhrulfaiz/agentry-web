// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot, Room } from '@/api/types'

vi.mock('next/navigation', () => ({
  usePathname: () => '/bots',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))

const apiMock = vi.hoisted(() => ({
  listBots: vi.fn(), listRooms: vi.fn(), listRoomMessages: vi.fn(), getSession: vi.fn(),
  listSessions: vi.fn(), listBotComputers: vi.fn(), listBotDepartments: vi.fn(), listSchedules: vi.fn(), listProblems: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { OverviewPage } = await import('@/ui/bots/overview/OverviewPage')
const { resetBotRosterCache } = await import('@/ui/bots/use-bot-roster')

const ada: Bot = {
  id: 'bot_ada', bot_id: 'bot_ada', object: 'bot', source_agent_id: null, name: 'Ada', description: null, handle: 'ada',
  greeting: null, social_prompt: null, presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
}
const room: Room = {
  id: 'room_ada', object: 'room', kind: 'dm', name: null, member_bot_ids: ['bot_ada'], busy: false,
  created_at: '2026-11-30T00:00:00Z', updated_at: '2026-11-30T00:00:00Z',
}
const now = Math.floor(Date.now() / 1000)
const session = (id: string, status: string, title: string) => ({
  id, status, last_active_at: now, metadata: { title }, agent: { id: 'agent_w', name: 'Writer' },
})

function setup(opts: { needs: boolean; sessions: unknown[]; bots?: Bot[]; busy?: boolean; lastText?: string }) {
  resetBotRosterCache()
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listBots.mockResolvedValue({ object: 'list', data: opts.bots ?? [ada] })
  apiMock.listRooms.mockResolvedValue({ object: 'list', data: opts.bots?.length === 0 ? [] : [{ ...room, busy: opts.busy ?? false }] })
  apiMock.listRoomMessages.mockResolvedValue({
    object: 'list',
    data: opts.lastText !== undefined ? [{ id: 'm0', object: 'room.message', room_id: 'room_ada', author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'assistant', text: opts.lastText, created_at: '2026-11-30T00:00:01Z' }] : opts.needs ? [{ id: 'm1', object: 'room.message', room_id: 'room_ada', author: { kind: 'bot', bot_id: 'bot_ada' }, role: 'approval', text: 'Allow push?', session_id: 'sess_1', action: { id: 'a1' }, created_at: '2026-11-30T00:00:01Z' }] : [],
  })
  apiMock.getSession.mockResolvedValue({ id: 'sess_1', status: 'requires_action', required_actions: [{ type: 'approval', id: 'a1', kind: 'tool_approval', prompt: 'Allow push?', options: ['approve', 'deny'] }] })
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: opts.sessions })
  apiMock.listProblems.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listBotComputers.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listBotDepartments.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [] })
}
afterEach(() => cleanup())
beforeEach(() => undefined)

describe('Overview', () => {
  it('shows Needs you first and hides sections with nothing in them', async () => {
    setup({ needs: true, sessions: [session('s1', 'idle', 'Quarterly notes')] })
    render(<OverviewPage />)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Needs you' })).toBeInTheDocument())
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(headings).toEqual(['Needs you', 'Working now', 'Your bots'])
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Overview')
    expect(screen.getByText('1 thing needs you')).toBeInTheDocument()
  })

  it('is about bots: agent chats are not listed', async () => {
    setup({ needs: false, sessions: [session('s2', 'in_progress', 'Draft report'), session('s3', 'idle', 'Quarterly notes')] })
    render(<OverviewPage />)
    await waitFor(() => expect(screen.getByText(/Nothing needs you/)).toBeInTheDocument())
    expect(screen.queryByText('Draft report')).toBeNull()
    expect(screen.queryByText('Quarterly notes')).toBeNull()
  })

  it('says so for a new user', async () => {
    setup({ needs: false, sessions: [], bots: [] })
    render(<OverviewPage />)
    await waitFor(() => expect(screen.getByText('No bots yet.')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'New bot' })).toBeInTheDocument()
  })

  it('lists bots by department with their menu, and can add a bot (departments are added from the bot panel)', async () => {
    setup({ needs: false, sessions: [], bots: [{ ...ada, id: 'bot_boss', name: 'Agentry', handle: 'agentry', crowned: true }, ada, { ...ada, id: 'bot_rex', name: 'Rex', handle: 'rex', department_id: 'dep_ops' }] })
    apiMock.listBotDepartments.mockResolvedValue({ object: 'list', data: [{ id: 'dep_ops', object: 'bot.department', name: 'Operations', position: 0 }] })
    render(<OverviewPage />)
    expect(await screen.findByRole('list', { name: 'Operations' })).toHaveTextContent('Rex')
    expect(screen.getByRole('list', { name: 'Bots' })).toHaveTextContent('Ada')
    expect(screen.getByRole('list', { name: 'Agentry' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New bot' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New department' })).toBeNull()
    expect(screen.getAllByRole('button', { name: /Rex/ }).length).toBeGreaterThan(0)
  })

  it('with nothing working, shows the bots ready instead of an empty Working now', async () => {
    setup({ needs: false, sessions: [] })
    render(<OverviewPage />)
    await waitFor(() => expect(screen.getByText(/Nothing needs you/)).toBeInTheDocument())
    expect(screen.queryByRole('list', { name: 'Active bots' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Working now' })).toBeNull()
    const tiles = screen.getByRole('list', { name: 'Ready bots' })
    expect(within(tiles).getByRole('link', { name: /Ada/ })).toHaveAttribute('href', expect.stringContaining('bot_ada'))
  })

  it('leads with a card for a working bot', async () => {
    setup({ needs: false, sessions: [], busy: true, lastText: '**Done** with `build`' })
    render(<OverviewPage />)
    await waitFor(() => expect(screen.getByRole('list', { name: 'Active bots' })).toBeInTheDocument())
    expect(screen.getByText(/1 bot working/)).toBeInTheDocument()
    expect(screen.getAllByText('Working').length).toBeGreaterThan(0)
    expect(screen.getByText('Working without a screen')).toBeInTheDocument()
    expect(screen.getByText('Done with build')).toBeInTheDocument()
  })
})
