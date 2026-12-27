// @vitest-environment jsdom
/** What the owner can change on the crowned Agentry bot, and what stays its own. */
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Bot } from '@/api/types'
import { describeAllowKey } from '@/approvals/levels'
import { familyToolTitle } from '@/chat/family-tools'

const apiMock = vi.hoisted(() => ({
  getLearning: vi.fn(), listSandboxEnvironments: vi.fn(), listSessions: vi.fn(), listSchedules: vi.fn(), listMcpServers: vi.fn(),
  listBotComputers: vi.fn(), getAgent: vi.fn(), updateAgent: vi.fn(), updateBot: vi.fn(), listBotDepartments: vi.fn(), listSandboxProviders: vi.fn(),
  listToolGroups: vi.fn(), listPresets: vi.fn(), getAgentTools: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})
const { BotDetails } = await import('@/ui/bots/BotDetails')

const CROWN: Bot = {
  id: 'agentry_bot', bot_id: 'agentry_bot', object: 'bot', source_agent_id: null, name: 'Agentry', description: 'Your main bot', handle: 'agentry', crowned: true,
  greeting: null, social_prompt: null, color: 'blue', presence: 'available', contact_scope: null, created_at: 1, updated_at: 2, computer: { kind: 'shared', environment_id: null },
}
const list = (data: unknown[]) => ({ object: 'list', data })

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset().mockResolvedValue(list([]))
  apiMock.getAgent.mockResolvedValue({ id: 'agentry_bot', built_in: true, host_tools: { allow: ['bash'] } })
  apiMock.getLearning.mockResolvedValue({ settings: { enabled: true, memory: true, auto_approve: false }, notes: [], skills: [] })
  apiMock.updateBot.mockResolvedValue(CROWN)
  const tool = (name: string, tokens: number) => ({ name, tokens })
  apiMock.listToolGroups.mockResolvedValue(list([
    { name: 'manage', title: 'Manage Agentry', description: 'Agents and projects.', tools: [tool('agent_list', 100), tool('agent_create', 3000)], tokens: 3100, defaults: { agent: 'loaded' } },
    { name: 'routines', title: 'Routines', description: 'Scheduled tasks.', tools: [tool('schedule_create', 1000)], tokens: 1000, defaults: { agent: 'loaded' } },
    { name: 'kanban', title: 'Kanban board', description: 'The board.', tools: [tool('agentry_kanban', 200)], tokens: 200, defaults: { agent: 'loaded' } },
    { name: 'browser', title: 'Browser', description: 'In a sandbox.', tools: [tool('browser_open', 700)], tokens: 700, defaults: {}, fromSandbox: true },
  ]))
  apiMock.getAgentTools.mockImplementation(async (_id: string, options: { place?: string } = {}) => ({
    object: 'agent.tools', groups: [], total_tokens: 0,
    tools: [
      { name: 'agent_list', group: 'manage', tokens: 100 }, { name: 'schedule_create', group: 'routines', tokens: 1000 },
      ...(options.place === 'app' ? [{ name: 'agent_create', group: 'manage', tokens: 3000 }, { name: 'agentry_kanban', group: 'kanban', tokens: 200 }] : []),
    ],
  }))
  apiMock.listMcpServers.mockResolvedValue(list([
    { id: 'mcp_1', server_label: 'tracepage', addon_id: 'addon_1', transport: { type: 'http', server_url: 'http://127.0.0.1:8398/mcp' } },
    { id: 'mcp_2', server_label: 'context7', transport: { type: 'http', server_url: 'https://mcp.context7.com/mcp' } },
  ]))
  render(<BotDetails bot={CROWN} bots={[CROWN]} onClose={vi.fn()} onSaved={vi.fn()} />)
})
afterEach(() => cleanup())

it('has no profile to edit and cannot be deleted, and saves its approvals alone', async () => {
  const user = userEvent.setup()
  await waitFor(() => expect(screen.getByRole('button', { name: /^Apps/ })).toBeEnabled())
  expect(screen.queryByRole('button', { name: /^Profile/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Delete bot' })).toBeNull()
  await user.click(screen.getByRole('button', { name: /^Approvals/ }))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(apiMock.updateBot).toHaveBeenCalledWith('agentry_bot', { approval_mode: 'ask', always_allow: [] }))
  expect(apiMock.updateAgent).not.toHaveBeenCalled()
})

it('uses every add-on until something is picked', async () => {
  const user = userEvent.setup()
  await waitFor(() => expect(screen.getByRole('button', { name: /^Apps/ })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: /^Apps/ }))
  expect(await screen.findByRole('switch', { name: 'tracepage' })).toBeChecked()
  expect(screen.getByRole('switch', { name: 'context7' })).not.toBeChecked()
  await user.click(screen.getByRole('switch', { name: 'context7' }))
  await user.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(apiMock.updateAgent).toHaveBeenCalledWith('agentry_bot', expect.objectContaining({ mcp_servers: ['mcp_1', 'mcp_2'] })))
})

it('has a tab for each place, with its own size and switches', async () => {
  const user = userEvent.setup()
  await waitFor(() => expect(screen.getByRole('button', { name: /^Tools/ })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: /^Tools/ }))
  expect(await screen.findByText('About 1.1k tokens on every first message')).toBeInTheDocument()
  expect(screen.queryByText('Kanban board')).toBeNull()
  // The API refuses a switch for what comes with a sandbox.
  expect(apiMock.getAgentTools).toHaveBeenCalledWith('agentry_bot', { loaded: ['manage', 'routines', 'kanban'], place: 'app' })
  await user.click(screen.getByRole('tab', { name: 'Ask Agentry' }))
  expect(await screen.findByText('About 4.3k tokens on every first message')).toBeInTheDocument()
  await user.click(within(screen.getByRole('radiogroup', { name: 'Manage Agentry' })).getByRole('radio', { name: 'Off' }))
  expect(screen.getByText('About 1.2k tokens on every first message')).toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: 'Bot mode' }))
  expect(screen.getByText('About 1.1k tokens on every first message')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(apiMock.updateAgent).toHaveBeenCalledWith('agentry_bot', expect.objectContaining({ tool_groups: {}, app_tool_groups: { manage: 'off' } })))
})

it('names the one-tool families in words', () => {
  expect(describeAllowKey('tool:agentry_workflows.run_step')).toBe('Workflows: run step')
  expect(familyToolTitle('agentry_kanban', { tool: 'add_card', arguments: {} })).toBe('Kanban: add card')
  expect(familyToolTitle('agentry_bots', '{"tool": "change_bot", "arg')).toBe('Bots: change bot')
  expect(familyToolTitle('bash', {})).toBeNull()
})
