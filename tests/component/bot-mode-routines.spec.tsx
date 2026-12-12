// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentSchedule, OAIAgentSession } from '@/api/types'

vi.mock('next/navigation', () => ({ usePathname: () => '/bots/scheduled', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
const apiMock = vi.hoisted(() => ({ listSchedules: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))

const { ScheduledPage } = await import('@/ui/scheduled/ScheduledPage')
const { PageScopeProvider } = await import('@/ui/shared/page-scope')
const { buildBotScope } = await import('@/ui/bots/use-bot-scope')

const task = (id: string, session: string): AgentSchedule => ({
  id, object: 'agent.schedule', title: `Task ${id}`, prompt: 'p', timing: { kind: 'daily', daily: { time: '09:00:00.000', time_zone: 'UTC' } },
  status: 'active', next_run_at: null, created_at: '', updated_at: '', revision: 'r', session_id: session, running: false, last_run: null,
})
const session = (id: string, roomId: string): OAIAgentSession => ({ id, metadata: { bot_id: 'bot_1', room_id: roomId }, last_active_at: 1 } as unknown as OAIAgentSession)

beforeEach(() => {
  apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [task('mine', 'sess_bot'), task('other', 'sess_chat')] })
})
afterEach(() => cleanup())

describe('Routines in Bot mode', () => {
  it('lists only tasks that run a bot and keeps their links under /bots', async () => {
    const scope = buildBotScope(
      [{ id: 'bot_1', name: 'Wren' } as never],
      new Map([['bot_1', [session('sess_bot', 'room_1')]]]),
      [],
    )
    render(<PageScopeProvider scope={scope}><ScheduledPage /></PageScopeProvider>)
    const link = await screen.findByRole('link', { name: /Task mine/ })
    expect(link).toHaveAttribute('href', '/bots/scheduled/mine')
    expect(screen.queryByText('Task other')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Routines' })).toBeInTheDocument()
    expect(scope.chatHref('sess_bot')).toBe('/bots/bot_1?chat=room_1')
  })
})
