// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublishedSite, PublishSiteResult } from '@/api/types'

vi.mock('next/navigation', () => ({ usePathname: () => '/published', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
const apiMock = vi.hoisted(() => ({ listPublished: vi.fn(), listAgents: vi.fn(), listBots: vi.fn(), unpublish: vi.fn(), publishedDomain: vi.fn(), setPublishedDomain: vi.fn(), listVaultSecrets: vi.fn(), saveVaultSecret: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))

const { PublishedPage } = await import('@/ui/published/PublishedPage')
const { PublishCard } = await import('@/ui/chat/PublishCard')
const { peekDraft } = await import('@/chat/draft')

const site: PublishedSite = { id: 'site_1', name: 'loan-calculator', destination: 'netlify', url: 'https://loan-1234.netlify.app', files: 14, size_bytes: 380_000, created_at: 1_760_000_000, updated_at: 1_760_000_100, session_id: 's1', agent_id: 'agent_1', bot_id: null }

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset()
  apiMock.listPublished.mockResolvedValue({ object: 'list', data: [site] })
  apiMock.listAgents.mockResolvedValue({ data: [{ id: 'agent_1', name: 'Builder' }] })
  apiMock.listBots.mockResolvedValue({ data: [] })
  apiMock.unpublish.mockResolvedValue(undefined)
  apiMock.listVaultSecrets.mockResolvedValue({ object: 'list', enabled: true, data: [] })
  apiMock.saveVaultSecret.mockResolvedValue({})
})
afterEach(() => cleanup())

describe('Published page', () => {
  it('lists the sites and unpublishes one after confirming', async () => {
    const user = userEvent.setup()
    render(<PublishedPage />)
    expect(await screen.findByText('loan-calculator')).toBeInTheDocument()
    expect(screen.getByText('Builder')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Unpublish' }))
    const buttons = await screen.findAllByRole('button', { name: 'Unpublish' })
    await user.click(buttons[buttons.length - 1]!)
    await waitFor(() => expect(apiMock.unpublish).toHaveBeenCalledWith('site_1'))
    await waitFor(() => expect(screen.queryByText('loan-calculator')).not.toBeInTheDocument())
  })
})

describe('a domain of its own', () => {
  it('shows the records to add, and the domain in the list once it works', async () => {
    const user = userEvent.setup()
    const none = { object: 'agent.published.domain', site_id: 'site_1', domain: null, state: null, records: [], reason: null }
    const waiting = { ...none, domain: 'shop.example.com', state: 'waiting', records: [{ type: 'CNAME', host: 'shop', value: 'loan-1234.netlify.app', found: false }] }
    apiMock.listPublished.mockResolvedValue({ object: 'list', data: [{ ...site, domain: null, domain_live: false }] })
    apiMock.publishedDomain.mockResolvedValueOnce(none).mockResolvedValue({ ...waiting, state: 'live' })
    apiMock.setPublishedDomain.mockResolvedValue(waiting)
    render(<PublishedPage />)
    await user.click(await screen.findByRole('button', { name: 'Domain of loan-calculator' }))
    await user.type(await screen.findByLabelText('Domain'), 'shop.example.com')
    await user.click(screen.getByRole('button', { name: 'Use this domain' }))
    expect(apiMock.setPublishedDomain).toHaveBeenCalledWith('site_1', 'shop.example.com')
    expect(await screen.findByRole('group', { name: 'CNAME record' })).toHaveTextContent('loan-1234.netlify.app')
    await user.click(screen.getByRole('button', { name: 'Check now' }))
    expect(await screen.findByText('Live')).toBeInTheDocument()
    apiMock.listPublished.mockResolvedValue({ object: 'list', data: [{ ...site, domain: 'shop.example.com', domain_live: true }] })
    await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    expect(await screen.findByRole('link', { name: 'shop.example.com/' })).toHaveAttribute('href', 'https://shop.example.com/')
  })
})

describe('publishing a site', () => {
  it('connects a host and drafts the request for it', async () => {
    const user = userEvent.setup()
    render(<PublishedPage />)
    await user.click(await screen.findByRole('button', { name: 'Connect Vercel' }))
    apiMock.listVaultSecrets.mockResolvedValue({ object: 'list', enabled: true, data: [{ name: 'VERCEL_TOKEN', last4: 'abcd' }] })
    await user.type(screen.getByLabelText('Access token'), 'tok_123')
    await user.click(screen.getByRole('button', { name: 'Save token' }))
    expect(apiMock.saveVaultSecret).toHaveBeenCalledWith('VERCEL_TOKEN', { kind: 'value', value: 'tok_123', agents: 'all' })
    expect(await screen.findByText('Connected · token ending abcd')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'What should the site be?' }), 'A party page')
    await user.click(screen.getByRole('button', { name: 'Build and publish' }))
    expect(peekDraft()).toContain('destination "vercel"): A party page')
  })
})

describe('publish card', () => {
  it('shows the address, Updated, and the skipped files', () => {
    const result: PublishSiteResult = { id: 'site_1', name: 'loan-calculator', url: site.url, destination: 'netlify', files: 14, size_bytes: 380_000, skipped: ['.env'], republished: true }
    render(<PublishCard site={result} />)
    expect(screen.getAllByText('https://loan-1234.netlify.app').length).toBeGreaterThan(0)
    expect(screen.getByText(/Updated/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', 'https://loan-1234.netlify.app')
    expect(screen.getByText('1 file was left out')).toBeInTheDocument()
  })
})
