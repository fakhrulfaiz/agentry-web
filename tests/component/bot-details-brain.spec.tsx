// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  getLearning: vi.fn(), listSandboxEnvironments: vi.fn(), listSessions: vi.fn(), listSchedules: vi.fn(),
  listBotComputers: vi.fn(), getAgent: vi.fn(), updateAgent: vi.fn(), listBotDepartments: vi.fn(), listSandboxProviders: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})
vi.mock('@/coding/tools', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>()
  const data = [{ id: 'coding:claude-code', kind: 'coding', name: 'Claude Code', available: true }, { id: 'coding:codex', kind: 'coding', name: 'Codex', available: true }, { id: 'dock/echo', kind: 'agent', name: 'Echo', available: true, models: [{ id: 'fast', label: 'fast' }] }]
  return { ...original, harnesses: { list: async () => ({ data }) }, codingTools: { list: async () => ({ data: inChat.tools, default_brain: null }), models: async () => ({ ok: true, default_model: 'GPT-9', models: [{ id: 'gpt-9', label: 'GPT-9' }, { id: 'mini', label: 'GPT-9 mini' }] }) } }
})

const inChat = vi.hoisted(() => ({ tools: [] as { id: string; in_chat?: boolean }[] }))

const { BotDetails } = await import('@/ui/bots/BotDetails')

const BOT: Bot = {
  id: 'bot_ada', bot_id: 'bot_ada', object: 'bot', source_agent_id: 'agent_ada', name: 'Ada', description: 'Helps', handle: 'ada',
  greeting: null, social_prompt: null, color: 'blue', presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
  computer: { kind: 'server', environment_id: null },
}

function open(tool: string) {
  apiMock.getAgent.mockResolvedValue({ id: 'bot_ada', instructions: '', brain: { tool } })
  render(<BotDetails bot={BOT} bots={[BOT]} onClose={vi.fn()} onSaved={vi.fn()} />)
}
const button = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title}`) })
const row = (title: string) => button(title).closest('li')!

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [] })
  apiMock.getLearning.mockResolvedValue({ settings: { enabled: true, memory: true, auto_approve: false }, notes: [], skills: [] })
  apiMock.listSandboxEnvironments.mockResolvedValue({ data: [] })
  apiMock.listBotDepartments.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listBotComputers.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listSandboxProviders.mockResolvedValue({ object: 'list', data: [{ name: 'host' }] })
})
afterEach(() => cleanup())

describe('a bot with an agent as its brain', () => {
  it('opens Tools and Apps for Claude Code on this computer', async () => {
    open('claude-code')
    await waitFor(() => expect(screen.getByText('Not with Claude Code')).toBeInTheDocument())
    expect(row('Skills')).toHaveTextContent('Not with Claude Code')
    expect(row('Subagents')).toHaveTextContent('Claude Code’s own')
    await waitFor(() => expect(row('Tools')).not.toHaveTextContent('Not with'))
    expect(button('Tools')).toBeEnabled()
    expect(button('Apps')).toBeEnabled()
    expect(row('Apps')).not.toHaveTextContent('Not with')
  })

  it('warns in Tools that Claude Code keeps its own terminal, files and web', async () => {
    open('claude-code')
    await waitFor(() => expect(row('Tools')).not.toHaveTextContent('Not with'))
    await userEvent.setup().click(button('Tools'))
    expect(await screen.findByText('Claude Code’s own terminal, files and web stay on')).toBeInTheDocument()
  })

  it('has everything of the bot where Claude Code answers in the chat itself', async () => {
    inChat.tools = [{ id: 'claude-code', in_chat: true }]
    try {
      open('claude-code')
      await waitFor(() => expect(row('Skills')).not.toHaveTextContent('Not with'))
      await waitFor(() => expect(button('Skills')).toBeEnabled())
      expect(row('Subagents')).not.toHaveTextContent('own')
      expect(row('Tools')).not.toHaveTextContent('Not with')
    } finally { inChat.tools = [] }
  })

  it('keeps them off for another agent', async () => {
    open('codex')
    await waitFor(() => expect(row('Tools')).toHaveTextContent('Not with Codex'))
    expect(row('Apps')).toHaveTextContent('Not with Codex')
  })

  it('turns off what does not reach an agent outside Agentry, and leaving it clears where it ran', async () => {
    apiMock.getAgent.mockResolvedValue({ id: 'bot_ada', instructions: '', brain: null, runs_on: 'dock/echo', model: 'fast' })
    apiMock.updateAgent.mockResolvedValue({ id: 'bot_ada', instructions: '', brain: { tool: 'codex', model: null }, runs_on: null, model: 'm1' })
    render(<BotDetails bot={BOT} bots={[BOT]} onClose={vi.fn()} onSaved={vi.fn()} />)
    for (const title of ['What it remembers', 'Tools', 'Apps', 'Skills', 'Subagents', 'Approvals']) await waitFor(() => expect(row(title)).toHaveTextContent('Not with Echo'))
    const user = userEvent.setup()
    await user.click(screen.getByRole('combobox', { name: /^Brain/ }))
    await user.click(await screen.findByRole('option', { name: 'Codex' }))
    await waitFor(() => expect(apiMock.updateAgent).toHaveBeenCalled())
    expect(apiMock.updateAgent.mock.calls[0]![1]).toEqual({ runs_on: 'default', brain: { tool: 'codex' } })
  })
})

describe('the two pickers', () => {
  it('offers the models the brain answers with, and a model change keeps the brain', async () => {
    apiMock.updateAgent.mockResolvedValue({ id: 'bot_ada', instructions: '', brain: { tool: 'codex', model: 'mini' } })
    open('codex')
    const model = await screen.findByRole('combobox', { name: /^Model/ })
    await waitFor(() => expect(model).toHaveTextContent('Default (GPT-9)'))
    const user = userEvent.setup()
    await user.click(model)
    await user.click(await screen.findByRole('option', { name: 'GPT-9 mini' }))
    await waitFor(() => expect(apiMock.updateAgent).toHaveBeenCalledWith('bot_ada', { brain: { tool: 'codex', model: 'mini' } }))
    expect(screen.getByRole('combobox', { name: /^Brain/ })).toHaveTextContent('Codex')
  })
})

describe('what a bot remembers', () => {
  it('shows what the bot is made of, and Edit goes to the section and back', async () => {
    // Its own folder or one you choose: only the desktop app has that choice.
    vi.stubGlobal('agentryHost', { chooseFolder: vi.fn(), call: vi.fn().mockResolvedValue(undefined) })
    apiMock.listSessions.mockResolvedValue({ object: 'list', data: [{ id: 's1' }] })
    apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [{ id: 'r1', session_id: 's1', title: 'Morning mail', status: 'active', next_run_at: null }] })
    open('codex')
    const user = userEvent.setup()
    await user.click(button('Overview'))
    await user.click(await screen.findByRole('button', { name: /^Routines, 1/ }))
    expect(screen.getByText('Morning mail')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close Routines' }))
    expect(screen.queryByRole('button', { name: /^Tools/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: /^Where it works, / }))
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('radiogroup', { name: 'Where it works' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('button', { name: /^Codex, Brain/ })).toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('saves the New skills choice and offers no learning switches', async () => {
    apiMock.updateAgent.mockResolvedValue({})
    open('codex')
    await waitFor(() => expect(row('Tools')).toHaveTextContent('Not with Codex'))
    const user = userEvent.setup()
    await user.click(button('What it remembers'))
    await user.click(await screen.findByRole('radio', { name: 'Approve automatically' }))
    expect(apiMock.updateAgent).toHaveBeenCalledWith('bot_ada', { learning: { enabled: true, memory: true, auto_approve: true } })
    expect(screen.queryByRole('switch', { name: 'Learn from chats' })).not.toBeInTheDocument()
  })
})
