// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '@/api/types'
import { BOTS_OFF_RUN, withFeatures } from '../helpers/features'

const nav = vi.hoisted(() => ({ push: vi.fn() }))
const agents = vi.hoisted(() => ([{
  id: 'agent_ada', name: 'Ada', model: 'm1', instructions: 'Sort the mail', description: 'Keeps your inbox tidy',
}]))
const apiMock = vi.hoisted(() => ({
  listAgents: vi.fn(),
  models: vi.fn(),
  createBot: vi.fn(),
  createSession: vi.fn(),
  updateAgent: vi.fn(),
  listSkills: vi.fn(),
  listInstalledSkills: vi.fn(),
  listHostTools: vi.fn(),
  getAgent: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const { AgentsPage } = await import('@/ui/agents/AgentsPage')

const BOT: Bot = {
  id: 'bot_ada', bot_id: 'bot_ada', object: 'bot', source_agent_id: 'agent_ada',
  name: 'Ada', description: 'Keeps your inbox tidy', handle: 'ada', greeting: null, social_prompt: null,
  presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
}

beforeEach(() => {
  nav.push.mockReset()
  for (const fn of Object.values(apiMock)) fn.mockReset()
  agents.splice(0, agents.length, { id: 'agent_ada', name: 'Ada', model: 'm1', instructions: 'Sort the mail', description: 'Keeps your inbox tidy' })
  apiMock.listAgents.mockImplementation(async () => ({ data: [...agents] }))
  apiMock.models.mockResolvedValue([{ id: 'm1', available: true }])
  apiMock.createBot.mockResolvedValue(BOT)
  apiMock.createSession.mockResolvedValue({ id: 'sess_maker' })
  apiMock.listSkills.mockResolvedValue({ data: [] })
  apiMock.listInstalledSkills.mockResolvedValue([])
  apiMock.listHostTools.mockResolvedValue([])
})
afterEach(() => cleanup())

async function openDialog() {
  const user = userEvent.setup()
  render(<AgentsPage />)
  await screen.findByText('Keeps your inbox tidy')
  await user.click(screen.getByRole('button', { name: 'More for Ada' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Evolve to bot' }))
  return { user, dialog: await screen.findByRole('dialog') }
}

describe('Evolve to bot', () => {
  const onlyWithBots = it.skipIf(BOTS_OFF_RUN)
  it('is not offered when bots is off', async () => {
    const user = userEvent.setup()
    render(withFeatures({ bots: false })(<AgentsPage />))
    await screen.findByText('Keeps your inbox tidy')
    await user.click(screen.getByRole('button', { name: 'More for Ada' }))
    await screen.findByRole('menuitem', { name: 'Export as JSON' })
    expect(screen.queryByRole('menuitem', { name: 'Evolve to bot' })).not.toBeInTheDocument()
  })

  onlyWithBots('shows one plain list of optional steps under a concise title and summary', async () => {
    const { dialog } = await openDialog()
    expect(dialog).toHaveAccessibleName('Make a bot from Ada')
    for (const label of [
      'Seed memory', 'Open its chat', 'Proactive schedule',
    ]) {
      expect(await screen.findByRole('checkbox', { name: label })).toBeInTheDocument()
    }
    expect(dialog).toHaveTextContent('m1')
    expect(screen.queryByRole('heading', { name: 'Optional steps' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Always copied' })).not.toBeInTheDocument()
  })

  onlyWithBots('creates the bot copy, seeds the maker chat with the chosen step and source id, and leaves the agent untouched', async () => {
    const { user } = await openDialog()
    await user.click(screen.getByRole('checkbox', { name: 'Seed memory' }))
    await user.click(screen.getByRole('button', { name: 'Make bot' }))

    await waitFor(() => expect(apiMock.createBot).toHaveBeenCalledWith({ source_agent_id: 'agent_ada', name: 'Ada' }))
    expect(apiMock.createSession).toHaveBeenCalledWith(expect.objectContaining({
      agentId: 'maker',
      text: expect.stringContaining('agent_ada'),
    }))
    expect(apiMock.createSession.mock.calls[0][0].text).toMatch(/seed memory/i)
    expect(nav.push).toHaveBeenCalledWith('/c/sess_maker')
    expect(apiMock.updateAgent).not.toHaveBeenCalled()
    expect(agents).toEqual([{ id: 'agent_ada', name: 'Ada', model: 'm1', instructions: 'Sort the mail', description: 'Keeps your inbox tidy' }])
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})
