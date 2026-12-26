// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '@/api/types'
import { isAllowed } from '@/server/allowlist'

const apiMock = vi.hoisted(() => ({
  getLearning: vi.fn(), listSandboxEnvironments: vi.fn(), updateBot: vi.fn(), listSessions: vi.fn(), listSchedules: vi.fn(),
  listBotComputers: vi.fn(), updateAgent: vi.fn(), getAgent: vi.fn(), listBotDepartments: vi.fn(),
  listSandboxProviders: vi.fn(), listSandboxServices: vi.fn(), listOwnComputers: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

// The live screen never connects here, so Watch falls back to the MJPEG stream.
class ClosedSocket {
  onclose: (() => void) | null = null
  constructor() { queueMicrotask(() => this.onclose?.()) }
  close() {}
}
const { BotDetails } = await import('@/ui/bots/BotDetails')
const { WatchPanel } = await import('@/ui/bots/WatchPanel')

const BOT: Bot = {
  id: 'bot_ada', bot_id: 'bot_ada', object: 'bot', source_agent_id: 'agent_ada', name: 'Ada', description: 'Helps', handle: 'ada',
  greeting: null, social_prompt: null, color: 'blue', presence: 'available', contact_scope: null, created_at: 1, updated_at: 2,
  computer: { kind: 'own', environment_id: null },
}

const DESKTOP_BOT: Bot = { ...BOT, computer: { kind: 'desktop', environment_id: 'env_1' } }

beforeEach(() => {
  vi.stubGlobal('WebSocket', ClosedSocket)
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listSessions.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listSchedules.mockResolvedValue({ object: 'list', data: [] })
  apiMock.getLearning.mockResolvedValue({ settings: { enabled: true, memory: true, auto_approve: false }, notes: [], skills: [] })
  apiMock.listSandboxEnvironments.mockResolvedValue({ data: [] })
  apiMock.listBotDepartments.mockResolvedValue({ object: 'list', data: [] })
  apiMock.getAgent.mockResolvedValue({ id: 'bot_ada', instructions: '' })
  apiMock.listBotComputers.mockResolvedValue({ object: 'list', data: [{ bot_id: 'bot_ada', kind: 'own', environment_id: null, name: null, place: null, state: 'none' }] })
  apiMock.updateAgent.mockResolvedValue({})
  apiMock.listOwnComputers.mockResolvedValue({ object: 'list', can_connect: true, away: [], data: [] })
  apiMock.updateBot.mockImplementation(async (_id: string, patch: Record<string, unknown>) => ({ ...BOT, ...patch }))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('bot computer', () => {
  it('saves the chosen kind and says it is not created yet', async () => {
    const user = userEvent.setup()
    render(<BotDetails bot={BOT} bots={[BOT]} onClose={vi.fn()} onSaved={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /Where it works/ }))
    expect(await screen.findByText('Not created yet')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Own desktop' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateBot).toHaveBeenCalled())
    expect(apiMock.updateBot.mock.calls[0]![1]).toMatchObject({ computer: { kind: 'desktop' } })
  })
})

describe('where a bot works', () => {
  it('moves it to another service or to this computer, says its files stay, and saves where', async () => {
    apiMock.listSandboxProviders.mockResolvedValue({ data: [{ name: 'host', default: true }] })
    const one = (id: string, name: string) => ({ id, object: 'agent.sandbox_service', name, managed: false, is_default: false, state: 'ready' })
    apiMock.listSandboxServices.mockResolvedValue({ object: 'list', here: 'computer', default_id: null, can_manage: true, data: [one('sbs_a', 'Home Docker'), one('sbs_b', 'Office')] })
    const bot: Bot = { ...BOT, computer: { kind: 'own', environment_id: 'env_1', service_id: 'sbs_a' } }
    const user = userEvent.setup()
    render(<BotDetails bot={bot} bots={[bot]} onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(await screen.findByText('Own sandbox on Home Docker')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Where it works/ }))
    await user.click(await screen.findByRole('combobox', { name: 'Where' }))
    await user.click(await screen.findByRole('option', { name: 'Office' }))
    expect(screen.getByText('Its files on Home Docker stay there.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateBot.mock.calls[0]?.[1]).toMatchObject({ computer: { kind: 'own', service_id: 'sbs_b' } }))
  })
})

describe('shared computer', () => {
  it('is the first choice, warns in one line, and saves as shared', async () => {
    const user = userEvent.setup()
    render(<BotDetails bot={BOT} bots={[BOT]} onClose={vi.fn()} onSaved={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /Where it works/ }))
    const choices = await screen.findAllByRole('checkbox')
    expect(choices.map((c) => c.getAttribute('aria-label') ?? c.textContent).slice(0, 2)).toEqual(['Shared sandbox', 'Own sandbox'])
    expect(screen.queryByText('Bots on it can read each other’s files.')).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: 'Shared sandbox' }))
    expect(screen.getByText('Bots on it can read each other’s files.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(apiMock.updateBot).toHaveBeenCalled())
    expect(apiMock.updateBot.mock.calls[0]![1]).toMatchObject({ computer: { kind: 'shared' } })
  })

  it('the computers page lists the shared computer once, with every bot on it', async () => {
    const { buildBotScope } = await import('@/ui/bots/use-bot-scope')
    const rows = ['bot_ada', 'bot_bob'].map((id) => ({ bot_id: id, kind: 'shared' as const, environment_id: 'env_shared', name: 'Shared computer', place: null, state: 'ready' as const }))
    const scope = buildBotScope([{ id: 'bot_ada', name: 'Ada' }, { id: 'bot_bob', name: 'Bob' }] as never, new Map(), rows.map((r) => r.environment_id), rows)
    expect([...scope.featuredEnvironmentIds]).toEqual(['env_shared'])
    expect(scope.environmentUsers?.get('env_shared')).toEqual(['Ada', 'Bob'])
  })
})

describe('Watch', () => {
  beforeEach(() => { apiMock.listBotComputers.mockResolvedValue({ object: 'list', data: [{ bot_id: 'bot_ada', kind: 'desktop', environment_id: 'env_1', name: null, place: null, state: 'ready' }] }) })
  it('changes to a window of your own computer, and lets the bot use it with one press', async () => {
    window.localStorage.clear()
    apiMock.listOwnComputers.mockResolvedValue({ object: 'list', can_connect: true, away: [], data: [{ id: 'cmp_a', name: 'Laptop', connected: true, control: true, windows: [{ id: 'win_1', title: 'Budget', app: 'Excel', minimized: false }], created_at: 1, service: null }, { id: 'cmp_b', name: 'Fedora', connected: false, control: true, windows: [], created_at: 1, service: null }] })
    apiMock.getAgent.mockResolvedValue({ id: 'bot_ada', instructions: '', computers: 'off' })
    const user = userEvent.setup()
    render(<WatchPanel bot={DESKTOP_BOT} room={null} sessionId={null} />)
    await user.click(await screen.findByRole('combobox', { name: 'Screen for Ada' }))
    expect(await screen.findByText('Not connected')).toBeInTheDocument()
    await user.click(await screen.findByRole('option', { name: 'Laptop · Budget' }))
    await user.click(await screen.findByRole('button', { name: 'Let Ada use them' }))
    expect(apiMock.updateAgent).toHaveBeenCalledWith('bot_ada', { computers: 'use' })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Let Ada use them' })).toBeNull())
    window.localStorage.clear()
  })

  it('asks for the screen only while it is open and the tab is visible', async () => {
    vi.useFakeTimers()
    const loads: string[] = []
    class FakeImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(value: string) { loads.push(value); queueMicrotask(() => this.onload?.()) }
    }
    vi.stubGlobal('Image', FakeImage)
    const view = render(<WatchPanel bot={DESKTOP_BOT} room={null} sessionId={null} />)
    // Real VNC is tried first and fails here; then it plays the live stream, and only when that fails refreshing pictures.
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    const stream = screen.getByRole('img', { name: 'Ada’s screen' })
    expect(screen.getByText(/simpler view/)).toBeInTheDocument()
    expect(stream.getAttribute('src')).toBe('/api/agentry/agents/environments/env_1/ports/6081/stream.mjpg')
    expect(loads).toHaveLength(0)
    fireEvent.error(stream)
    await act(async () => { await vi.advanceTimersByTimeAsync(3100) })
    expect(loads.length).toBeGreaterThanOrEqual(3)
    expect(loads[0]).toContain('/api/agentry/agents/environments/env_1/ports/6081/screen.png?t=')
    view.unmount()
    const after = loads.length
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(loads.length).toBe(after)
  })

  it('Full screen asks the browser for full screen and shows the bar with Exit', async () => {
    const user = userEvent.setup()
    const request = vi.fn().mockResolvedValue(undefined)
    HTMLElement.prototype.requestFullscreen = request
    render(<WatchPanel bot={DESKTOP_BOT} room={null} sessionId={null} />)
    await user.click(await screen.findByRole('button', { name: 'Full screen' }))
    expect(request).toHaveBeenCalled()
    const frame = request.mock.contexts[0] as HTMLElement
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => frame })
    act(() => { document.dispatchEvent(new Event('fullscreenchange')) })
    expect(await screen.findByRole('button', { name: 'Exit full screen' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Take control' }).length).toBeGreaterThan(0)
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null })
  })

  it('the proxy lets only the screen picture through, and bot computers do not collide with a bot id', () => {
    expect(isAllowed('GET', '/agents/environments/env_1/ports/6081/screen.png')).toBe(true)
    expect(isAllowed('GET', '/agents/environments/env_1/ports/8080/screen.png')).toBe(false)
    expect(isAllowed('GET', '/agents/bots/computers')).toBe(true)
  })
})

describe('ScreenCard', () => {
  const desktop: Bot = { ...BOT, computer: { kind: 'desktop', environment_id: 'env_d' } }
  it('shows only for a busy desktop bot and opens Watch', async () => {
    const { botPanel } = await import('@/ui/bots/panel-store')
    const { ScreenCard } = await import('@/ui/bots/ScreenCard')
    const view = render(<ScreenCard bot={desktop} isBusy={false} />)
    expect(screen.queryByText(/is using its computer/)).toBeNull()
    view.rerender(<ScreenCard bot={BOT} isBusy />)
    expect(screen.queryByText(/is using its computer/)).toBeNull()
    view.rerender(<ScreenCard bot={desktop} isBusy />)
    expect(screen.getByText('Ada is using its computer')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Watch' }))
    await waitFor(() => expect(screen.queryByText(/is using its computer/)).toBeNull())
    botPanel.close()
  })
})
