// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import type { AutoDelete, StorageReport, TracingSettings } from '@/api/types'
import { clearPageCache } from '@/ui/page-cache'
import { MetricsTab } from '@/ui/settings/monitoring/MetricsTab'
import { TracingTab } from '@/ui/settings/monitoring/TracingTab'
import { StoragePage } from '@/ui/settings/StoragePage'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }))

const report: StorageReport = { object: 'storage', measured_at: null, measuring: false, parts: [], largest_chats: [], leftovers: { bytes: 0, count: 0, newest_at: null }, server: null }
const off: AutoDelete = { chat_days: null, run_days: null, preview: { chats: 0, runs: 0 }, last_run: null }
const tracing: TracingSettings = { enabled: true, url: 'http://collector:4318/v1/traces', header_names: ['Authorization'], include_text: false, last_sent_at: null, last_error: null }

afterEach(() => {
  cleanup()
  clearPageCache()
  vi.restoreAllMocks()
})

describe('auto-delete', () => {
  it('shows what would go and saves only after confirming', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'getStorage').mockResolvedValue(report)
    const read = vi.spyOn(api, 'getAutoDelete').mockImplementation(async (days) => (days ? { ...off, preview: { chats: 7, runs: 0 } } : off))
    const save = vi.spyOn(api, 'saveAutoDelete').mockResolvedValue({ ...off, chat_days: 90 })
    render(<StoragePage />)
    const pick = async () => {
      await user.click(await screen.findByRole('combobox', { name: 'Delete chats not used for' }))
      await user.click(screen.getByRole('option', { name: '90 days' }))
      return screen.findByRole('alertdialog')
    }

    const dialog = await pick()
    expect(read).toHaveBeenLastCalledWith({ chat_days: 90 })
    expect(dialog).toHaveTextContent('7 chats would be deleted now, with their files. This cannot be undone.')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(save).not.toHaveBeenCalled()

    await user.click(within(await pick()).getByRole('button', { name: 'Turn on' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ chat_days: 90 }))
  })
})

describe('tracing headers', () => {
  it('are not sent while untouched, and a change asks for the saved value again', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'getTracing').mockResolvedValue(tracing)
    const save = vi.spyOn(api, 'saveTracing').mockResolvedValue(tracing)
    render(<TracingTab />)

    await user.click(await screen.findByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenLastCalledWith({ enabled: true, url: tracing.url, include_text: false })

    await user.click(screen.getByRole('button', { name: 'Add header' }))
    await user.type(screen.getByRole('textbox', { name: 'Name of header' }), 'x-team')
    await user.type(screen.getByLabelText('Value of x-team'), 'a')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Type the value of Authorization again, or remove it.')).toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(1)

    await user.type(screen.getByLabelText('Value of Authorization'), 'Basic abc')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ headers: { Authorization: 'Basic abc', 'x-team': 'a' } }))
  })
})

describe('metrics token', () => {
  it('is shown once, and gone when the tab is opened again', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'getMetrics').mockResolvedValueOnce({ enabled: false, path: '/metrics' }).mockResolvedValue({ enabled: true, path: '/metrics' })
    vi.spyOn(api, 'setMetrics').mockResolvedValue({ enabled: true, path: '/metrics', token: 'agm_secret' })
    const first = render(<MetricsTab />)
    await user.click(await screen.findByRole('switch', { name: 'Offer metrics to Prometheus' }))
    expect(await screen.findByDisplayValue('agm_secret')).toBeInTheDocument()
    first.unmount()

    render(<MetricsTab />)
    await screen.findByRole('switch', { name: 'Offer metrics to Prometheus' })
    expect(screen.queryByDisplayValue('agm_secret')).toBeNull()
  })
})
