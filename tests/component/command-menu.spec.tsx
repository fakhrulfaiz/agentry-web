// @vitest-environment jsdom
import '../helpers/dom'
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const push = vi.hoisted(() => vi.fn())
const api = vi.hoisted(() => ({ listSessions: vi.fn(), listBots: vi.fn(), searchChats: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/' }))
vi.mock('@/api/client', () => ({ api }))

import { CommandMenu } from '@/ui/shell/CommandMenu'
import { commandMenu } from '@/ui/shell/command-menu-store'

beforeEach(() => {
  vi.clearAllMocks()
  commandMenu.set(false)
  window.localStorage.clear()
  api.listSessions.mockResolvedValue({ data: [{ id: 's1', metadata: { title: 'Trip to Japan' }, last_active_at: 1 }] })
  api.listBots.mockResolvedValue({ data: [] })
  api.searchChats.mockResolvedValue({ data: [{ session_id: 's2', title: 'Money', in: 'user', snippet: 'my budget is small', at: 1, bot_id: null, room_id: null }] })
})

afterEach(cleanup)

describe('CommandMenu', () => {
  it('opens with Ctrl+K, shows recent chats, and goes to a chat by what was said in it', async () => {
    const user = userEvent.setup()
    render(<CommandMenu />)
    await user.keyboard('{Control>}k{/Control}')
    expect(await screen.findByText('Trip to Japan')).toBeInTheDocument()
    await user.type(screen.getByRole('combobox'), 'budget')
    await user.click(await screen.findByText('Money'))
    expect(push).toHaveBeenCalledWith('/c/s2')
    await waitFor(() => expect(screen.queryByRole('combobox')).not.toBeInTheDocument())
  })

  it('looks in what agents did when Steps is on, and searches again at once', async () => {
    const user = userEvent.setup()
    render(<CommandMenu />)
    await user.keyboard('{Control>}k{/Control}')
    await user.type(await screen.findByRole('combobox'), 'budget')
    await screen.findByText('Money')
    expect(api.searchChats).toHaveBeenLastCalledWith('budget', false)
    api.searchChats.mockResolvedValue({ data: [{ session_id: 's3', title: 'Sums', in: 'step', snippet: 'bash command: python3 budget.py', at: 1, bot_id: null, room_id: null }] })
    await user.click(screen.getByRole('button', { name: 'Steps' }))
    expect(await screen.findByText('Sums')).toBeInTheDocument()
    expect(api.searchChats).toHaveBeenLastCalledWith('budget', true)
  })

  it('still finds chats by title with an API that has no search', async () => {
    api.searchChats.mockRejectedValue(new Error('404'))
    const user = userEvent.setup()
    render(<CommandMenu />)
    await user.keyboard('{Control>}k{/Control}')
    await user.type(await screen.findByRole('combobox'), 'jap')
    await waitFor(() => expect(api.searchChats).toHaveBeenCalled())
    expect(await screen.findByText('Trip to Japan')).toBeInTheDocument()
  })
})
