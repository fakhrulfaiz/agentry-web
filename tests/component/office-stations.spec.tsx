// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

const apiMock = vi.hoisted(() => ({ listSchedules: vi.fn(), runSchedule: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => '/bots/office', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

const { StationPanel } = await import('@/ui/bots/office/StationPanel')
const data = { bots: [], needs: [{ botId: 'b1', name: 'Nova', summary: 'Run rm -rf build?' }], problems: [], onOpenChat: vi.fn(), onProblemsChanged: vi.fn() }

afterEach(() => cleanup())

describe('office stations', () => {
  it('runs a scheduled task from the schedule board', async () => {
    apiMock.listSchedules.mockResolvedValue({ data: [{ id: 's1', title: 'Weekly report', running: false, next_run_at: null, status: 'active' }] })
    apiMock.runSchedule.mockResolvedValue({})
    const user = userEvent.setup()
    render(<StationPanel kind="schedule" data={data} onClose={vi.fn()} />)
    await user.click(await screen.findByRole('button', { name: 'Run now' }))
    await waitFor(() => expect(apiMock.runSchedule).toHaveBeenCalledWith('s1'))
  })

  it('shows who needs you in the mailbox and opens their chat', async () => {
    const user = userEvent.setup()
    render(<StationPanel kind="inbox" data={data} onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Answer' }))
    expect(data.onOpenChat).toHaveBeenCalledWith('b1')
  })
})
