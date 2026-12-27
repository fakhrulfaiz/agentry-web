// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Brain } from '@/coding/brain'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/' }))
const apiMock = vi.hoisted(() => ({ models: vi.fn(), createSession: vi.fn(), listSkills: vi.fn(), listCommands: vi.fn(), listAgents: vi.fn(), listSandboxEnvironments: vi.fn(), listSandboxProviders: vi.fn(), listSandboxTemplates: vi.fn(), sendMessage: vi.fn(async () => ({})) }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))
vi.mock('@/ui/shell/TopBar', () => ({ TopBar: () => null }))
const standard = vi.hoisted(() => ({ brain: null as Brain | null, run: vi.fn(), here: {} as { signed_in_here?: boolean; without_sandbox?: boolean } }))
vi.mock('@/coding/tools', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/coding/tools')>()),
  harnesses: { list: async () => ({ data: [{ id: 'dock/echo', kind: 'agent', name: 'Echo', available: true, models: [{ id: 'fast', label: 'fast' }] },
    { id: 'coding:claude-code', kind: 'coding', name: 'Claude Code', available: true, models: [{ id: 'opus', label: 'Opus' }] }, { id: 'coding:codex', kind: 'coding', name: 'Codex', available: true }] }) },
  codingTools: { run: standard.run, list: async () => ({ data: [{ id: 'claude-code', name: 'Claude Code', signed_in: true, ...standard.here, model: null }, { id: 'codex', name: 'Codex', signed_in: false, model: null }], default_brain: standard.brain }) },
}))

const { NewChat } = await import('@/ui/chat/NewChat')
const input = () => screen.queryByRole('combobox', { name: 'Message input' }) ?? screen.getByRole('textbox', { name: 'Message input' })
const brain = () => screen.getByRole('combobox', { name: /^Brain/ })

beforeEach(() => {
  apiMock.createSession.mockReset()
  apiMock.createSession.mockResolvedValue({ id: 's1', agent: {} })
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

  it('has Claude Code in the same menu, with its models; the chat is made for it and the message goes to it', async () => {
    standard.brain = null
    standard.run.mockReset().mockResolvedValue({})
    apiMock.listSandboxEnvironments.mockResolvedValue({ object: 'list', data: [{ id: 'env_this_computer', object: 'agent.environment', type: 'self_hosted', status: 'connected', provider: 'host', name: 'x', created_at: 1 }], has_more: false })
    render(<NewChat />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('combobox', { name: /^Brain/ }))
    expect(await screen.findByText('Sign in first')).toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'Claude Code' }))
    await user.click(screen.getByRole('combobox', { name: /^Model/ }))
    await user.click(await screen.findByRole('option', { name: 'Opus' }))
    await user.type(input(), 'hello{Enter}')
    await waitFor(() => expect(standard.run).toHaveBeenCalledWith('s1', { to: 'claude-code', task: 'hello', newSession: false, brain: true }))
    expect(apiMock.createSession.mock.calls[0]![0]).toMatchObject({ text: '', brain: { tool: 'claude-code', model: 'opus' } })
  })

  it('a brain that answers in the chat itself gets an ordinary message', async () => {
    standard.brain = { tool: 'claude-code', model: null }
    standard.run.mockReset().mockResolvedValue({})
    apiMock.createSession.mockResolvedValueOnce({ id: 's1', agent: { brain: { tool: 'claude-code', in_chat: true } } })
    apiMock.listSandboxEnvironments.mockResolvedValue({ object: 'list', data: [{ id: 'env_this_computer', object: 'agent.environment', type: 'self_hosted', status: 'connected', provider: 'host', name: 'x', created_at: 1 }], has_more: false })
    render(<NewChat />)
    await waitFor(() => expect(brain()).toHaveTextContent('Claude Code'))
    await userEvent.setup().type(input(), 'hello{Enter}')
    await waitFor(() => expect(apiMock.sendMessage).toHaveBeenCalledWith('s1', 'hello', {}))
    expect(standard.run).not.toHaveBeenCalled()
    standard.brain = null
  })

  it('the default brain gets the first message too', async () => {
    standard.brain = { tool: 'claude-code', model: null }
    standard.run.mockReset().mockResolvedValue({})
    apiMock.listSandboxEnvironments.mockResolvedValue({ object: 'list', data: [{ id: 'env_this_computer', object: 'agent.environment', type: 'self_hosted', status: 'connected', provider: 'host', name: 'x', created_at: 1 }], has_more: false })
    render(<NewChat />)
    await waitFor(() => expect(brain()).toHaveTextContent('Claude Code'))
    await userEvent.setup().type(input(), 'hello{Enter}')
    await waitFor(() => expect(standard.run).toHaveBeenCalled())
    expect(apiMock.createSession.mock.calls[0]![0]).toMatchObject({ brain: { tool: 'claude-code' } })
    standard.brain = null
  })

  it('one that is signed in for sandboxes only gets a sandbox for the chat, and the page says so', async () => {
    standard.here = { signed_in_here: false }
    standard.run.mockReset().mockResolvedValue({})
    apiMock.listSandboxEnvironments.mockResolvedValue({ object: 'list', data: [{ id: 'env_this_computer', object: 'agent.environment', type: 'self_hosted', status: 'connected', provider: 'host', name: 'x', created_at: 1 }], has_more: false })
    apiMock.listSandboxProviders.mockResolvedValue({ object: 'list', data: [{ object: 'sandbox.provider', name: 'sandbox', default: false, available: true, capabilities: { templateFields: [], files: true, exec: true } }], has_more: false })
    render(<NewChat />)
    const user = userEvent.setup()
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Runs in' })).toHaveTextContent('Sandbox'))
    await user.click(await screen.findByRole('combobox', { name: /^Brain/ }))
    await user.click(await screen.findByRole('option', { name: 'Claude Code' }))
    expect(screen.getByRole('combobox', { name: 'Runs in' })).toHaveTextContent('Empty sandbox')
    await user.type(input(), 'hello{Enter}')
    await waitFor(() => expect(standard.run).toHaveBeenCalled())
    expect(apiMock.createSession.mock.calls[0]![0]).toMatchObject({ environmentId: 'new:' })
    expect(apiMock.createSession.mock.calls[0]![0]).not.toHaveProperty('directory')
    standard.here = {}
  })

  it('one that needs no sandbox as the brain gets none; asked for with @ it still does', async () => {
    standard.here = { without_sandbox: true, signed_in_here: false }
    apiMock.listSandboxEnvironments.mockResolvedValue({ object: 'list', data: [{ id: 'env_this_computer', object: 'agent.environment', type: 'self_hosted', status: 'connected', provider: 'host', name: 'x', created_at: 1 }], has_more: false })
    standard.brain = { tool: 'claude-code', model: null }
    standard.run.mockReset().mockResolvedValue({})
    apiMock.sendMessage.mockClear()
    apiMock.createSession.mockResolvedValue({ id: 's1', agent: { brain: { tool: 'claude-code', in_chat: true } } })
    apiMock.listSandboxProviders.mockResolvedValue({ object: 'list', data: [{ object: 'sandbox.provider', name: 'sandbox', default: false, available: true, capabilities: { templateFields: [], files: true, exec: true } }], has_more: false })
    render(<NewChat />)
    const user = userEvent.setup()
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Runs in' })).toHaveTextContent('Sandbox'))
    await waitFor(() => expect(brain()).toHaveTextContent('Claude Code'))
    expect(screen.getByRole('combobox', { name: 'Runs in' })).not.toHaveTextContent('Empty sandbox')
    await user.type(input(), 'hello{Enter}')
    await waitFor(() => expect(apiMock.sendMessage).toHaveBeenCalledWith('s1', 'hello', {}))
    expect(apiMock.createSession.mock.calls[0]![0]).not.toHaveProperty('environmentId')
    cleanup()
    render(<NewChat />)
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Runs in' })).toHaveTextContent('Sandbox'))
    await user.type(input(), '@claude-code fix it{Enter}')
    await waitFor(() => expect(standard.run).toHaveBeenCalled())
    expect(apiMock.createSession.mock.calls.at(-1)![0]).toMatchObject({ environmentId: 'new:' })
    standard.here = {}
    standard.brain = null
  })
})
