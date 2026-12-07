// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NetworkLogHost, SandboxTemplate } from '@/api/types'

const apiMock = vi.hoisted(() => ({
  getEnvironmentNetworkLog: vi.fn(),
  updateSandboxTemplate: vi.fn(),
  updateSandboxEnvironmentNetwork: vi.fn(),
}))
vi.mock('@/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/client')>()),
  api: apiMock,
}))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))

const { NetworkPanel } = await import('@/ui/sandboxes/NetworkPanel')

const template = (over: Partial<SandboxTemplate> = {}): SandboxTemplate => ({
  id: 'tpl_1',
  object: 'agent.environment.template',
  name: 'Sites',
  created_at: 1,
  updated_at: 1,
  files: [],
  network: { access: 'restricted', allowed_domains: ['github.com'] },
  allowed_sites: ['github.com'],
  packages: { npm: [], python: [], system: [] },
  provider: 'sandbox',
  image: 'img:1',
  resources: { cpus: 1, memory_mb: 1024 },
  built_in: false,
  place: 'place_1',
  unsupported_fields: [],
  ...over,
})

const host = (over: Partial<NetworkLogHost>): NetworkLogHost => ({
  host: 'example.com',
  count: 3,
  allowed: false,
  last_at: 1_760_000_000,
  ...over,
})

beforeEach(() => {
  apiMock.getEnvironmentNetworkLog.mockReset()
  apiMock.updateSandboxTemplate.mockReset()
  apiMock.updateSandboxEnvironmentNetwork.mockReset()
})
afterEach(cleanup)

describe('NetworkPanel', () => {
  it('shows sites log with blocked-only filter and refresh', async () => {
    const user = userEvent.setup()
    apiMock.getEnvironmentNetworkLog.mockResolvedValue({
      object: 'list',
      data: [host({ host: 'ok.com', allowed: true, count: 2 }), host({ host: 'bad.com', allowed: false, count: 5 })],
    })
    render(<NetworkPanel environmentId="env_1" template={template()} onTemplateChanged={vi.fn()} />)

    expect(await screen.findByText('bad.com')).toBeInTheDocument()
    expect(screen.getByText('ok.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /refresh/i })).toBeInTheDocument()
    expect(screen.getByText(/1 blocked/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /blocked only/i }))
    expect(screen.getByText('bad.com')).toBeInTheDocument()
    expect(screen.queryByText('ok.com')).not.toBeInTheDocument()
  })

  it('allows a blocked site and reloads', async () => {
    const user = userEvent.setup()
    const onTemplateChanged = vi.fn()
    apiMock.getEnvironmentNetworkLog.mockResolvedValue({ object: 'list', data: [host({ host: 'bad.com', allowed: false })] })
    apiMock.updateSandboxTemplate.mockResolvedValue(template({ allowed_sites: ['github.com', 'bad.com'] }))
    render(<NetworkPanel environmentId="env_1" template={template()} onTemplateChanged={onTemplateChanged} />)

    await screen.findByText('bad.com')
    await user.click(screen.getByRole('button', { name: 'Allow this site' }))
    await user.click(await screen.findByRole('button', { name: 'Allow site' }))
    await waitFor(() => expect(apiMock.updateSandboxTemplate).toHaveBeenCalledWith('tpl_1', {
      network: 'sites',
      allowed_sites: ['github.com', 'bad.com'],
    }))
    expect(onTemplateChanged).toHaveBeenCalled()
  })

  it('changes this sandbox network mode without touching the template', async () => {
    const user = userEvent.setup()
    apiMock.getEnvironmentNetworkLog.mockResolvedValue({ object: 'list', data: [] })
    apiMock.updateSandboxEnvironmentNetwork.mockResolvedValue({})
    const onModeChanged = vi.fn()
    const onTemplateChanged = vi.fn()
    render(<NetworkPanel environmentId="env_1" template={template()} network="sites" allowedSites={['github.com']} onTemplateChanged={onTemplateChanged} onModeChanged={onModeChanged} />)

    await screen.findByText(/1 allowed host/)
    await user.click(screen.getByRole('combobox', { name: /network access/i }))
    await user.click(await screen.findByRole('option', { name: /no internet/i }))
    await waitFor(() => expect(apiMock.updateSandboxEnvironmentNetwork).toHaveBeenCalledWith('env_1', { network: 'off', allowed_sites: ['github.com'] }))
    expect(onModeChanged).toHaveBeenCalled()
    expect(onTemplateChanged).not.toHaveBeenCalled()
  })

  it('edits the sandbox own allowed sites', async () => {
    const user = userEvent.setup()
    apiMock.getEnvironmentNetworkLog.mockResolvedValue({ object: 'list', data: [] })
    apiMock.updateSandboxEnvironmentNetwork.mockResolvedValue({})
    render(<NetworkPanel environmentId="env_1" template={template()} network="sites" allowedSites={['github.com']} onTemplateChanged={vi.fn()} />)

    await user.click(await screen.findByRole('button', { name: 'Edit sites' }))
    const input = screen.getByRole('textbox', { name: /hosts/i })
    await user.clear(input)
    await user.type(input, 'example.com, *.test.com')
    await user.click(screen.getByRole('button', { name: 'Save sites' }))
    await waitFor(() => expect(apiMock.updateSandboxEnvironmentNetwork).toHaveBeenCalledWith('env_1', { network: 'sites', allowed_sites: ['example.com', '*.test.com'] }))
  })

  it('shows a plain note for open mode and does not fetch the log', () => {
    render(<NetworkPanel environmentId="env_1" template={template({ network: { access: 'enabled', allowed_domains: [] } })} onTemplateChanged={vi.fn()} />)
    expect(screen.getByText(/Not logged/i)).toBeInTheDocument()
    expect(apiMock.getEnvironmentNetworkLog).not.toHaveBeenCalled()
  })

  it('shows no-internet note for off mode and does not fetch the log', () => {
    render(<NetworkPanel environmentId="env_1" template={template({ network: { access: 'disabled', allowed_domains: [] } })} onTemplateChanged={vi.fn()} />)
    expect(screen.getByText('No internet.')).toBeInTheDocument()
    expect(apiMock.getEnvironmentNetworkLog).not.toHaveBeenCalled()
  })
})
