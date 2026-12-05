// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/usage',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const apiMock = vi.hoisted(() => ({
  getUsage: vi.fn(), getUsageLimits: vi.fn(), saveUsageLimits: vi.fn(), listUsagePrices: vi.fn(), saveUsagePrice: vi.fn(), listBots: vi.fn(), listAgents: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return { ...original, api: { ...original.api, ...apiMock } }
})

const { UsagePage } = await import('@/ui/usage/UsagePage')
const { UsageLimitsPage } = await import('@/ui/settings/UsageLimitsPage')

const today = new Date()
const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
const total = { cost_usd: 3.42, input_tokens: 1000, output_tokens: 500, cached_tokens: 0, turns: 4, unpriced_turns: 0 }
const report = (data: unknown[]) => ({ object: 'list', from: key, to: key, total, data })

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  window.localStorage.clear()
})
afterEach(cleanup)

describe('Usage page', () => {
  it('shows the answer as the headline, the breakdown, and a Set a price link for unpriced models', async () => {
    apiMock.getUsage.mockImplementation(async (q: { group: string }) => {
      if (q.group === 'day') return report([{ key, label: key, cost_usd: 0.61, input_tokens: 1, output_tokens: 1, cached_tokens: 0, turns: 1 }])
      if (q.group === 'bot') return report([{ key: 'bot_ada', label: 'Ada', cost_usd: 1.5, input_tokens: 10, output_tokens: 5, cached_tokens: 0, turns: 2 }])
      return report([
        { key: 'm1', label: 'gpt-x', cost_usd: 3.42, input_tokens: 2000, output_tokens: 500, cached_tokens: 0, turns: 3 },
        { key: 'm2', label: 'deepseek-y', cost_usd: null, input_tokens: 10, output_tokens: 5, cached_tokens: 0, turns: 1 },
      ])
    })
    const user = userEvent.setup()
    render(<UsagePage />)
    expect(await screen.findByText('$3.42 this month · $0.61 today')).toBeInTheDocument()
    expect(screen.getByText('gpt-x')).toBeInTheDocument()
    expect(screen.getByText('Set a price')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'By bot' }))
    expect(await screen.findByText('Ada')).toBeInTheDocument()
    expect(apiMock.getUsage).toHaveBeenCalledWith(expect.objectContaining({ group: 'bot' }))
  })
})

describe('Settings → Usage & limits', () => {
  it('saves the limits it shows', async () => {
    apiMock.getUsageLimits.mockResolvedValue({ daily_usd: null, monthly_usd: 50, per_bot: {}, per_agent: {}, warn_at: 0.8 })
    apiMock.listBots.mockResolvedValue({ data: [{ id: 'bot_ada', name: 'Ada' }] })
    apiMock.listAgents.mockResolvedValue({ data: [] })
    apiMock.listUsagePrices.mockResolvedValue({ data: [] })
    apiMock.saveUsageLimits.mockResolvedValue({})
    const user = userEvent.setup()
    render(<UsageLimitsPage />)
    await user.type(await screen.findByLabelText('Daily limit in dollars'), '5')
    await user.type(screen.getByLabelText('Ada daily limit'), '1.5')
    await user.click(screen.getByRole('button', { name: 'Save limits' }))
    await waitFor(() => expect(apiMock.saveUsageLimits).toHaveBeenCalled())
    expect(apiMock.saveUsageLimits).toHaveBeenCalledWith({ daily_usd: 5, monthly_usd: 50, per_bot: { bot_ada: { daily_usd: 1.5 } }, per_agent: {}, warn_at: 0.8 })
  })
})
