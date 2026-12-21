// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ answers: new Map<string, unknown>(), made: [] as Array<[string, unknown]> }))
vi.mock('@/ui/shared/choose-folder', () => ({
  desktopCall: async (name: string, arg?: unknown) => { calls.made.push([name, arg]); return calls.answers.get(name) },
}))
const api = vi.hoisted(() => ({ getScreenState: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...api } }
})
import { ScreenView } from '@/ui/preview/ScreenView'

beforeEach(() => { api.getScreenState.mockReset(); api.getScreenState.mockResolvedValue({}) })
afterEach(() => { cleanup(); calls.made.length = 0; calls.answers.clear() })

describe('This computer\'s screen beside a chat', () => {
  it('shows the picture the app took, says when a bot uses it, and stops bots', async () => {
    calls.answers.set('screen-frame', { image: 'data:image/jpeg;base64,AAA', width: 1600, height: 1000, busy: true, stopped: false })
    calls.answers.set('screen-stop', { ok: true, stopped: true })
    render(<ScreenView />)
    expect(await screen.findByRole('img', { name: 'This computer\'s screen' })).toHaveAttribute('src', 'data:image/jpeg;base64,AAA')
    expect(screen.getByText('A bot is using it')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Stop bots' }))
    expect(calls.made).toContainEqual(['screen-stop', true])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Let bots use it' })).toBeInTheDocument())
  })

  it('lists what the bot did on the screen under the picture, newest first', async () => {
    calls.answers.set('screen-frame', { image: 'data:image/jpeg;base64,AAA', width: 1600, height: 1000, busy: true, stopped: false })
    api.getScreenState.mockResolvedValue({ activity: [
      { id: 3, label: 'Type hello', status: 'running', at: Date.now() },
      { id: 2, label: 'Take a screenshot', status: 'failed', at: Date.now() - 120_000 },
      { id: 1, label: 'Open Notepad', status: 'done', at: Date.now() - 180_000 },
    ] })
    render(<ScreenView />)
    const rows = await screen.findAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Type hello'), expect.stringContaining('Take a screenshot'), expect.stringContaining('Open Notepad'),
    ])
    expect(screen.getByRole('img', { name: 'Failed' })).toBeInTheDocument()
    expect(rows[1]).toHaveTextContent('2 min ago')
  })

  it('shows no activity with an API that does not list it', async () => {
    calls.answers.set('screen-frame', { image: 'data:image/jpeg;base64,AAA', width: 1600, height: 1000, busy: false, stopped: false })
    render(<ScreenView />)
    await screen.findByRole('img', { name: 'This computer\'s screen' })
    expect(screen.queryByText('Activity')).toBeNull()
  })

  it('on Wayland shows the screen live once the person asks, and stops when the view goes', async () => {
    calls.answers.set('screen-frame', { error: 'unsupported' })
    const track = { stop: vi.fn(), addEventListener: vi.fn() }
    const getDisplayMedia = vi.fn().mockResolvedValue({ getTracks: () => [track] })
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia } })
    const view = render(<ScreenView />)
    await userEvent.click(await screen.findByRole('button', { name: 'Show my screen' }))
    expect(getDisplayMedia).toHaveBeenCalledWith({ video: true, audio: false })
    expect(await screen.findByLabelText('This computer\'s screen')).toBeInstanceOf(HTMLVideoElement)
    view.unmount()
    expect(track.stop).toHaveBeenCalled()
  })

  it('says so when the screen is not shared', async () => {
    calls.answers.set('screen-frame', { error: 'unsupported' })
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia: vi.fn().mockRejectedValue(new Error('denied')) } })
    render(<ScreenView />)
    await userEvent.click(await screen.findByRole('button', { name: 'Show my screen' }))
    expect(await screen.findByText('The screen was not shared')).toBeInTheDocument()
  })

  it('says so where the screen cannot be shown (Wayland)', async () => {
    calls.answers.set('screen-frame', { error: 'unsupported' })
    api.getScreenState.mockResolvedValue({ activity: [{ id: 1, label: 'Open Notepad', status: 'done', at: Date.now() }] })
    render(<ScreenView />)
    expect(await screen.findByRole('button', { name: 'Show my screen' })).toBeInTheDocument()
    // The picture is what is missing, not what the bot did.
    expect(await screen.findByText('Open Notepad')).toBeInTheDocument()
  })
})
