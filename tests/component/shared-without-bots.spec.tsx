// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withFeatures } from '../helpers/features'

const apiMock = vi.hoisted(() => ({
  listBots: vi.fn(),
  listAgents: vi.fn(),
  listPublished: vi.fn(),
  listVaultSecrets: vi.fn(),
  listVaultSources: vi.fn(),
  getUsageLimits: vi.fn(),
  getUsage: vi.fn(),
  listKanbanCards: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/client')>()
  return new Proxy({ ...original, api: new Proxy(original.api, { get: (target, key: string) => (key in apiMock ? (apiMock as Record<string, unknown>)[key] : (target as unknown as Record<string, unknown>)[key]) }) }, {})
})
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const { MemoryPage } = await import('@/ui/memory/MemoryPage')
const { VaultPage } = await import('@/ui/settings/VaultPage')
const { UsageLimitsPage } = await import('@/ui/settings/UsageLimitsPage')
const { PublishedPage } = await import('@/ui/published/PublishedPage')
const { ChatKanban } = await import('@/ui/kanban/ChatKanban')

const EMPTY = { object: 'list', data: [], first_id: null, last_id: null, has_more: false }

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listBots.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listAgents.mockResolvedValue(EMPTY)
  apiMock.listKanbanCards.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listPublished.mockResolvedValue({ object: 'list', data: [] })
  apiMock.listVaultSecrets.mockResolvedValue({ object: 'list', data: [], enabled: true })
  apiMock.listVaultSources.mockResolvedValue({ object: 'list', data: [] })
  apiMock.getUsageLimits.mockResolvedValue({ daily_usd: null, monthly_usd: null, warn_at: 0.8, per_bot: {}, per_agent: {} })
  apiMock.getUsage.mockResolvedValue({ total: { cost_usd: 0 } })
})
afterEach(cleanup)

describe('shared pages with bots off', () => {
  it('the Memory page does not call listBots', async () => {
    render(withFeatures({ bots: false })(<MemoryPage />))
    await waitFor(() => expect(apiMock.listAgents).toHaveBeenCalled())
    expect(apiMock.listBots).not.toHaveBeenCalled()
  })

  it('the Memory page calls listBots when bots is on', async () => {
    render(withFeatures({ bots: true })(<MemoryPage />))
    await waitFor(() => expect(apiMock.listBots).toHaveBeenCalled())
  })

  it.each([
    ['Vault', () => <VaultPage />, () => apiMock.listAgents],
    ['Usage limits', () => <UsageLimitsPage />, () => apiMock.getUsageLimits],
    ['Published', () => <PublishedPage />, () => apiMock.listPublished],
  ])('%s does not call listBots when bots is off, and does when on', async (_name, page, probe) => {
    render(withFeatures({ bots: false })(page()))
    await waitFor(() => expect(probe()).toHaveBeenCalled())
    expect(apiMock.listBots).not.toHaveBeenCalled()
    cleanup()
    render(withFeatures({ bots: true })(page()))
    await waitFor(() => expect(apiMock.listBots).toHaveBeenCalled())
  })

  it('the Kanban chat view renders without listBots', async () => {
    const { container } = render(withFeatures({ bots: false })(<ChatKanban />))
    await waitFor(() => expect(container.firstChild).not.toBeNull())
    expect(apiMock.listBots).not.toHaveBeenCalled()
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
  })
})
