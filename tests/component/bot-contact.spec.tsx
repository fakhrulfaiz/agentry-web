// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '@/api/types'

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push }) }))

const apiMock = vi.hoisted(() => ({
  getLearning: vi.fn(),
  listSandboxEnvironments: vi.fn(),
  updateBot: vi.fn(),
  listSessions: vi.fn(),
  listSchedules: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { BotContactCard } = await import('@/ui/bots/BotContactCard')
const { BotDetails } = await import('@/ui/bots/BotDetails')
const { BotDock } = await import('@/ui/bots/BotDock')
const { botPanel } = await import('@/ui/bots/panel-store')

function bot(id: string, name: string, handle: string): Bot {
  return {
    id, bot_id: id, object: 'bot', source_agent_id: `agent_${id}`,
    name, description: `${name} helps with the team`, handle, greeting: `Hi from ${name}`,
    social_prompt: 'Be brief', icon: 'sparkles', color: 'blue', presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
  }
}

const BOTS = [bot('bot_ada', 'Ada', 'ada'), bot('bot_bob', 'Bob', 'bob')]
const onChanged = vi.fn((_next: Bot) => undefined)

beforeEach(() => {
  onChanged.mockClear()
  apiMock.updateBot.mockReset()
  apiMock.updateBot.mockImplementation(async (_id: string, patch: Record<string, unknown>) => ({ ...BOTS[0], ...patch }))
  apiMock.listSessions.mockReset()
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listSchedules.mockReset()
  apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [] })
  apiMock.getLearning.mockReset()
  apiMock.getLearning.mockResolvedValue({ settings: { enabled: false }, notes: [], skills: [] })
  apiMock.listSandboxEnvironments.mockReset()
  apiMock.listSandboxEnvironments.mockResolvedValue({ data: [] })
  botPanel.close()
})
afterEach(() => cleanup())

function renderDetails(target: Bot = BOTS[0]!) {
  return render(<BotDetails bot={target} bots={BOTS} model="test-model" onClose={vi.fn()} onSaved={onChanged} />)
}

/** Opens one of the panel's pages from its row. */
async function open(user: ReturnType<typeof userEvent.setup>, row: RegExp) {
  await user.click(screen.getByRole('button', { name: row }))
}

describe('bot contact card', () => {
  it('shows the handle and presence, and opens the bot’s chat with its details', async () => {
    const user = userEvent.setup()
    render(<BotContactCard bot={BOTS[0]!} onTalk={vi.fn((_bot: Bot) => undefined)} />)
    expect(screen.getByText('@ada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Talk to Ada' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Settings for Ada' }))
    expect(nav.push).toHaveBeenCalledWith('/bots/bot_ada')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('bot details panel', () => {
  it('docks beside the page without blocking it', async () => {
    render(<BotDock bot={BOTS[0]!} bots={BOTS}><button type="button">Send</button></BotDock>)
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    botPanel.open('details')
    expect(await screen.findByRole('complementary', { name: 'Bot details' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Close details' }))
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('lists what the bot is, each row opening its own page with a way back', async () => {
    const user = userEvent.setup()
    renderDetails()
    expect(screen.getByText('test-model')).toBeInTheDocument()
    expect(await screen.findByText('Off')).toBeInTheDocument()
    await open(user, /^Behaviour/)
    expect(screen.getByRole('group', { name: 'Behaviour' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await open(user, /^Routines/)
    expect(screen.getByRole('group', { name: 'Routines' })).toBeInTheDocument()
  })

  it('rejects a handle another bot already uses without calling the API', async () => {
    const user = userEvent.setup()
    renderDetails()
    await open(user, /^Profile/)
    await user.clear(screen.getByLabelText('Handle'))
    await user.type(screen.getByLabelText('Handle'), 'bob')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findAllByText('This handle is already used.')).length).toBeGreaterThan(0)
    expect(apiMock.updateBot).not.toHaveBeenCalled()
  })

  it('saves profile edits without overwriting a live presence', async () => {
    const user = userEvent.setup()
    renderDetails({ ...BOTS[0]!, presence: 'working' })
    await open(user, /^Profile/)
    await user.clear(screen.getByLabelText('Greeting'))
    await user.type(screen.getByLabelText('Greeting'), 'Still here')
    await user.click(screen.getByRole('button', { name: 'Change icon' }))
    await user.click(await screen.findByRole('button', { name: 'Email' }))
    await user.click(await screen.findByRole('button', { name: 'Teal' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateBot).toHaveBeenCalledWith('bot_ada', expect.objectContaining({ greeting: 'Still here', icon: 'mail', color: 'teal' })))
    expect(apiMock.updateBot.mock.calls[0]?.[1]).not.toHaveProperty('presence')
    expect(onChanged).toHaveBeenCalled()
  })

  it('saves behaviour, sending presence only when the owner changes it', async () => {
    const user = userEvent.setup()
    renderDetails()
    await open(user, /^Behaviour/)
    await user.clear(screen.getByLabelText('Social prompt'))
    await user.type(screen.getByLabelText('Social prompt'), 'Keep it short')
    await user.type(screen.getByLabelText('Contact scope'), 'bob')
    await user.click(screen.getByRole('combobox', { name: 'Presence' }))
    await user.click(await screen.findByRole('option', { name: 'Paused' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateBot).toHaveBeenCalledWith('bot_ada', expect.objectContaining({ social_prompt: 'Keep it short', contact_scope: ['bot_bob'], presence: 'paused' })))
  })

  it('keeps what is being typed when the chat refreshes the bot', async () => {
    const user = userEvent.setup()
    const view = renderDetails()
    await open(user, /^Profile/)
    await user.clear(screen.getByLabelText('Greeting'))
    await user.type(screen.getByLabelText('Greeting'), 'Half written')
    view.rerender(<BotDetails bot={{ ...BOTS[0]! }} bots={[...BOTS]} onClose={vi.fn()} onSaved={onChanged} />)
    expect(screen.getByLabelText('Greeting')).toHaveValue('Half written')
  })
})
