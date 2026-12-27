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

const { UsageOverview } = await import('@/ui/usage/UsageOverview')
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

import { BOTS_OFF_RUN } from '../helpers/features'

describe('Settings → Usage overview', () => {
  it('shows the total, each model with its share, and a breakdown by bot on request', async () => {
    apiMock.getUsage.mockImplementation(async (q: { group: string }) => {
      if (q.group === 'day') return report([{ key, label: key, cost_usd: 3.42, input_tokens: 1000, output_tokens: 500, cached_tokens: 0, turns: 4 }])
      if (q.group === 'bot') return report([{ key: 'bot_ada', label: 'Ada', cost_usd: 1.5, input_tokens: 10, output_tokens: 5, cached_tokens: 0, turns: 2 }])
      return report([
        { key: 'm1', label: 'gpt-x', cost_usd: 3.42, input_tokens: 2000, output_tokens: 500, cached_tokens: 0, turns: 3 },
        { key: 'm2', label: 'deepseek-y', cost_usd: null, input_tokens: 10, output_tokens: 5, cached_tokens: 0, turns: 1 },
      ])
    })
    const user = userEvent.setup()
    render(<UsageOverview />)
    expect(await screen.findAllByText('$3.42')).not.toHaveLength(0)
    expect(screen.getAllByText('gpt-x').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('combobox', { name: 'Break down by' }))
    await user.click(await screen.findByRole('option', { name: 'Bots' }))
    expect(await screen.findByText('Ada')).toBeInTheDocument()
    expect(apiMock.getUsage).toHaveBeenCalledWith(expect.objectContaining({ group: 'bot' }))
  })
})

describe('Settings → Usage limits', () => {
  it('asks for UTC days and warns about models with no price', async () => {
    apiMock.getUsageLimits.mockResolvedValue({ daily_usd: null, monthly_usd: null, per_bot: {}, per_agent: {}, warn_at: 0.8 })
    apiMock.listBots.mockResolvedValue({ data: [] })
    apiMock.listAgents.mockResolvedValue({ data: [] })
    const used = (key: string) => ({ ...total, key, label: key, unpriced_turns: 2 })
    apiMock.getUsage.mockResolvedValue(report([used('no-price'), used('priced-since')]))
    const price = { provider: 'p', input: null, output: null, cached_input: null }
    const prices = [{ ...price, model: 'no-price', source: 'none' as const }, { ...price, model: 'priced-since', input: 1, output: 2, source: 'catalog' as const }]
    const onSetPrice = vi.fn()
    render(<UsageLimitsPage prices={prices} onSetPrice={onSetPrice} />)
    expect(await screen.findByText("no-price has no price, so it doesn't count toward limits.")).toBeInTheDocument()
    expect(apiMock.getUsage).toHaveBeenCalledWith(expect.objectContaining({ tz: 'UTC', from: new Date().toISOString().slice(0, 10) }))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Set a price' }))
    expect(onSetPrice).toHaveBeenCalled()
  })

  it.skipIf(BOTS_OFF_RUN)('saves the limits it shows', async () => {
    apiMock.getUsageLimits.mockResolvedValue({ daily_usd: null, monthly_usd: 50, per_bot: {}, per_agent: {}, warn_at: 0.8 })
    apiMock.listBots.mockResolvedValue({ data: [{ id: 'bot_ada', name: 'Ada' }] })
    apiMock.listAgents.mockResolvedValue({ data: [] })
    apiMock.listUsagePrices.mockResolvedValue({ data: [] })
    apiMock.saveUsageLimits.mockResolvedValue({})
    const user = userEvent.setup()
    render(<UsageLimitsPage />)
    await user.type(await screen.findByLabelText('Daily limit in dollars'), '5')
    await user.click(screen.getByRole('combobox', { name: 'Add a limit for' }))
    await user.click(await screen.findByRole('option', { name: 'Ada' }))
    await user.type(await screen.findByLabelText('Ada daily limit'), '1.5')
    await user.click(screen.getByRole('button', { name: 'Save limits' }))
    await waitFor(() => expect(apiMock.saveUsageLimits).toHaveBeenCalled())
    expect(apiMock.saveUsageLimits).toHaveBeenCalledWith({ daily_usd: 5, monthly_usd: 50, per_bot: { bot_ada: { daily_usd: 1.5 } }, per_agent: {}, warn_at: 0.8 })
  })
})
