// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Brain } from '@/coding/brain'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/' }))
const apiMock = vi.hoisted(() => ({ models: vi.fn(), createSession: vi.fn(), listSkills: vi.fn(), listCommands: vi.fn(), listAgents: vi.fn(), listSandboxEnvironments: vi.fn(), listSandboxProviders: vi.fn(), listSandboxTemplates: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))
vi.mock('@/ui/shell/TopBar', () => ({ TopBar: () => null }))
const standard = vi.hoisted(() => ({ brain: null as Brain | null }))
vi.mock('@/coding/tools', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/coding/tools')>()),
  harnesses: { list: async () => ({ data: [{ id: 'dock/echo', kind: 'agent', name: 'Echo', available: true, models: [{ id: 'fast', label: 'fast' }] }] }) },
  codingTools: { list: async () => ({ data: [], default_brain: standard.brain }) },
}))

const { NewChat } = await import('@/ui/chat/NewChat')
const input = () => screen.queryByRole('combobox', { name: 'Message input' }) ?? screen.getByRole('textbox', { name: 'Message input' })
const brain = () => screen.getByRole('combobox', { name: /^Brain/ })

beforeEach(() => {
  apiMock.createSession.mockReset()
  apiMock.createSession.mockResolvedValue({ id: 's1' })
  apiMock.models.mockResolvedValue([{ id: 'm1', available: true }])
  for (const list of [apiMock.listAgents, apiMock.listSandboxEnvironments, apiMock.listSandboxProviders, apiMock.listSandboxTemplates]) list.mockResolvedValue({ object: 'list', data: [], has_more: false })
})
afterEach(() => cleanup())

describe('a new chat with an agent outside Agentry', () => {
  it('starts with the one picked', async () => {
    standard.brain = null
    render(<NewChat />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('combobox', { name: /^Brain/ }))
    await user.click(await screen.findByRole('option', { name: 'Echo' }))
    await user.click(screen.getByRole('combobox', { name: /^Model/ }))
    await user.click(await screen.findByRole('option', { name: 'fast' }))
    await user.type(input(), 'hello{Enter}')
    await waitFor(() => expect(apiMock.createSession).toHaveBeenCalled())
    expect(apiMock.createSession.mock.calls[0]![0]).toMatchObject({ runsOn: 'dock/echo', model: 'fast' })
  })

  it('shows the default one, and Agentry picked instead is what the chat asks for', async () => {
    standard.brain = { runs_on: 'dock/echo', model: null }
    render(<NewChat />)
    await waitFor(() => expect(brain()).toHaveTextContent('Echo'))
    const user = userEvent.setup()
    await user.click(brain())
    await user.click(await screen.findByRole('option', { name: 'Agentry' }))
    await user.type(input(), 'hello{Enter}')
    await waitFor(() => expect(apiMock.createSession).toHaveBeenCalled())
    expect(apiMock.createSession.mock.calls[0]![0]).toMatchObject({ model: 'm1' })
    expect(apiMock.createSession.mock.calls[0]![0].runsOn ?? null).toBeNull()
  })
})
