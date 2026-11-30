// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  updateBot: vi.fn(),
  listSessions: vi.fn(),
  listSchedules: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { BotContactCard } = await import('@/ui/bots/BotContactCard')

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
})
afterEach(() => cleanup())

function renderCard() {
  return render(<BotContactCard bot={BOTS[0]!} bots={BOTS} onTalk={vi.fn((_bot: Bot) => undefined)} onChanged={onChanged} />)
}

describe('bot contact card', () => {
  it('shows the handle and presence, and has Talk to and settings actions', () => {
    renderCard()
    expect(screen.getByText('@ada')).toBeInTheDocument()
    expect(screen.getByText('available')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Ada' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Talk to Ada' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Settings for Ada' })).toBeInTheDocument()
  })

  it('rejects a handle another bot already uses without calling the API', async () => {
    const user = userEvent.setup()
    renderCard()
    await user.click(screen.getByRole('button', { name: 'Settings for Ada' }))
    const dialog = await screen.findByRole('dialog')
    const handle = within(dialog).getByLabelText('Handle')
    await user.clear(handle)
    await user.type(handle, 'bob')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('This handle is already used.')).toBeInTheDocument()
    expect(apiMock.updateBot).not.toHaveBeenCalled()
  })

  it('does not overwrite a live presence when saving other settings', async () => {
    const user = userEvent.setup()
    const working: Bot = { ...BOTS[0]!, presence: 'working' }
    render(<BotContactCard bot={working} bots={BOTS} onTalk={vi.fn((_bot: Bot) => undefined)} onChanged={onChanged} />)
    await user.click(screen.getByRole('button', { name: 'Settings for Ada' }))
    const dialog = await screen.findByRole('dialog')
    await user.clear(within(dialog).getByLabelText('Greeting'))
    await user.type(within(dialog).getByLabelText('Greeting'), 'Still here')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateBot).toHaveBeenCalledTimes(1))
    expect(apiMock.updateBot.mock.calls[0]?.[1]).not.toHaveProperty('presence')
  })

  it('sends presence when the owner explicitly changes it', async () => {
    const user = userEvent.setup()
    renderCard()
    await user.click(screen.getByRole('button', { name: 'Settings for Ada' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('combobox', { name: 'Presence' }))
    await user.click(await screen.findByRole('option', { name: 'Paused' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateBot).toHaveBeenCalledWith('bot_ada', expect.objectContaining({ presence: 'paused' })))
  })

  it('saves the edited handle, greeting, social text and contact scope', async () => {
    const user = userEvent.setup()
    renderCard()
    await user.click(screen.getByRole('button', { name: 'Settings for Ada' }))
    const dialog = await screen.findByRole('dialog')
    await user.clear(within(dialog).getByLabelText('Handle'))
    await user.type(within(dialog).getByLabelText('Handle'), 'ada-new')
    await user.clear(within(dialog).getByLabelText('Greeting'))
    await user.type(within(dialog).getByLabelText('Greeting'), 'Hey there')
    await user.clear(within(dialog).getByLabelText('Social prompt'))
    await user.type(within(dialog).getByLabelText('Social prompt'), 'Keep it short')
    await user.clear(within(dialog).getByLabelText('Contact scope'))
    await user.type(within(dialog).getByLabelText('Contact scope'), 'bob')
    await user.click(within(dialog).getByRole('button', { name: 'Change icon' }))
    await user.click(await screen.findByRole('button', { name: 'Email' }))
    await user.click(await screen.findByRole('button', { name: 'Teal' }))
    expect(apiMock.updateBot).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateBot).toHaveBeenCalledWith('bot_ada', {
      handle: 'ada-new',
      greeting: 'Hey there',
      social_prompt: 'Keep it short',
      contact_scope: ['bot_bob'],
      icon: 'mail',
      color: 'teal',
    }))
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ handle: 'ada-new' }))
  })

  it('organises settings into identity, behaviour and routines sections', async () => {
    const user = userEvent.setup()
    renderCard()
    await user.click(screen.getByRole('button', { name: 'Settings for Ada' }))
    const drawer = await screen.findByRole('dialog')
    expect(within(drawer).getByRole('group', { name: 'Identity' })).toBeInTheDocument()
    expect(within(drawer).getByRole('group', { name: 'Behaviour' })).toBeInTheDocument()
    expect(within(drawer).getByRole('group', { name: 'Routines' })).toBeInTheDocument()
  })

  it('closes the settings drawer on Escape', async () => {
    const user = userEvent.setup()
    renderCard()
    await user.click(screen.getByRole('button', { name: 'Settings for Ada' }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('keeps Save reachable from the close button and saves without touching presence', async () => {
    const user = userEvent.setup()
    renderCard()
    await user.click(screen.getByRole('button', { name: 'Settings for Ada' }))
    const drawer = await screen.findByRole('dialog')
    within(drawer).getByRole('button', { name: /close/i }).focus()
    await user.tab()
    await user.click(within(drawer).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateBot).toHaveBeenCalledTimes(1))
    expect(apiMock.updateBot.mock.calls[0]?.[1]).not.toHaveProperty('presence')
  })
})
