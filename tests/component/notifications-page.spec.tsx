// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotificationSettings } from '@/api/types'

const apiMock = vi.hoisted(() => ({ getNotifications: vi.fn(), saveNotifications: vi.fn(), sendTestNotification: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))

const { NotificationsPage } = await import('@/ui/settings/NotificationsPage')

const base: NotificationSettings = {
  kinds: { needs_you: true, problems: true, schedule_done: false, usage: true, workflow: true },
  quiet_hours: null,
  destinations: [{ binding_id: 'chb_1', provider: 'telegram', label: 'Telegram · @me', enabled: true }],
}

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.getNotifications.mockResolvedValue(base)
  apiMock.saveNotifications.mockImplementation((patch: { kinds?: object }) => Promise.resolve({ ...base, kinds: { ...base.kinds, ...patch.kinds } }))
  apiMock.sendTestNotification.mockResolvedValue({ sent: 1 })
})
afterEach(() => cleanup())

describe('Notifications settings', () => {
  it('saves a switch as a partial change and can send a test', async () => {
    const user = userEvent.setup()
    render(<NotificationsPage onOpenChannels={vi.fn()} />)
    await user.click(await screen.findByRole('switch', { name: 'Scheduled runs you mark' }))
    await waitFor(() => expect(apiMock.saveNotifications).toHaveBeenCalledWith({ kinds: { schedule_done: true } }))
    await user.click(screen.getByRole('button', { name: 'Send a test' }))
    await waitFor(() => expect(apiMock.sendTestNotification).toHaveBeenCalled())
    expect(await screen.findByText(/Sent to 1 place/)).toBeInTheDocument()
  })

  it('turns quiet hours on with the browser time zone', async () => {
    const user = userEvent.setup()
    render(<NotificationsPage onOpenChannels={vi.fn()} />)
    await user.click(await screen.findByRole('switch', { name: 'Quiet hours' }))
    await waitFor(() => expect(apiMock.saveNotifications).toHaveBeenCalledWith({ quiet_hours: expect.objectContaining({ start: '22:00', end: '07:00', tz: expect.any(String) }) }))
  })

  it('points to Channels when nothing is paired', async () => {
    apiMock.getNotifications.mockResolvedValue({ ...base, destinations: [] })
    const onOpenChannels = vi.fn()
    const user = userEvent.setup()
    render(<NotificationsPage onOpenChannels={onOpenChannels} />)
    expect(await screen.findByText('Pair Telegram in Channels to get messages.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open Channels' }))
    expect(onOpenChannels).toHaveBeenCalled()
  })
})
