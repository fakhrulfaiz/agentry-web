// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogEntry } from '@/connectors/catalog'
import type { McpServer } from '@/api/types'
import { ConnectorDirectory } from '@/ui/settings/ConnectorDirectory'

const registry = vi.hoisted(() => ({ servers: [] as unknown[], failed: false, reload: vi.fn(async () => {}) }))
vi.mock('@/connectors/use-registry', async (orig) => ({
  ...(await orig<typeof import('@/connectors/use-registry')>()),
  useRegistry: () => ({ servers: registry.servers, loading: false, failed: registry.failed, reload: registry.reload }),
}))

function stubStatus(connected: string[] | null) {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ connected, checkedAt: Date.now(), stale: false })))
}

beforeEach(() => { registry.servers = []; registry.failed = false; stubStatus(null) })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const many: CatalogEntry[] = Array.from({ length: 30 }, (_, i) => ({ slug: `app${i}`, name: `App ${i}`, category: i % 2 ? 'email' : 'crm', toolCount: i }))
const entries: CatalogEntry[] = [{ slug: 'linear', name: 'Linear', category: 'project management', toolCount: 9 }, { slug: 'gmail', name: 'Gmail', category: 'email', toolCount: 63 }, ...many]
const featured = [entries[1]!]

const failedServer = { id: 'mcp_stripe', object: 'agent.mcp_server', server_label: 'stripe', description: null, transport: { type: 'http', server_url: 'x' }, allowed_tools: null, required: false, tools: null, last_test: { ok: false, tools_count: 0, at: 1, error: { code: 'unauthorized', message: 'Key rejected' } }, created_at: 1, updated_at: 1, used_by: [] } as McpServer

const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)

describe('ConnectorDirectory', () => {
  it('lists connected apps first, then MCP servers, then Composio apps', async () => {
    registry.servers = [failedServer]
    stubStatus(['gmail'])
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    await screen.findByRole('heading', { name: 'Connected' })
    expect(headings()).toEqual(['Connected', 'MCP servers', 'More apps through Composio'])
    expect(within(screen.getByRole('list', { name: 'Connected connectors' })).getAllByRole('listitem').map((li) => within(li).getAllByText(/Gmail|Stripe/)[0]?.textContent).sort()).toEqual(['Gmail', 'Stripe'])
  })

  it('shows 12 Composio apps with Show all', async () => {
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    expect(within(screen.getByRole('list', { name: 'Connectors' })).getAllByRole('listitem')).toHaveLength(12)
    await userEvent.click(screen.getByRole('button', { name: /Show all/ }))
    expect(within(screen.getByRole('list', { name: 'Connectors' })).getAllByRole('listitem').length).toBeGreaterThan(12)
    expect(screen.queryByRole('button', { name: /Show all/ })).not.toBeInTheDocument()
  })

  it('one search filters all sections into a single result list with source tags', async () => {
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search connectors' }), 'linear')
    expect(headings()).toEqual(['Results'])
    const items = within(screen.getByRole('list', { name: 'Connectors' })).getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(within(items[0]!).getByText('Composio')).toBeInTheDocument()
    expect(within(items[0]!).getByText('MCP')).toBeInTheDocument()
  })

  it('search that matches nothing shows one line', async () => {
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search connectors' }), 'zzzz')
    expect(screen.getAllByText('No connectors match your search.')).toHaveLength(1)
  })

  it('an app in both catalogs shows once with both ways', () => {
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    expect(screen.getAllByRole('button', { name: 'Connect Linear' })).toHaveLength(1)
    expect(screen.queryByRole('link', { name: 'Connect Linear' })).not.toBeInTheDocument()
  })

  it('Connect on a two-way app opens the dialog with Composio preselected', async () => {
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    await userEvent.click(screen.getByRole('button', { name: 'Connect Linear' }))
    expect(screen.getByRole('radio', { name: /Connect with Composio/ })).toBeChecked()
  })

  it('an MCP-only app opens straight to its fields', async () => {
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    await userEvent.click(screen.getByRole('button', { name: 'Connect Context7' }))
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Context7 API key')).toBeInTheDocument()
  })

  it('a Composio-only Connect still links to a new chat with the prefilled message', () => {
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    expect(screen.getByRole('link', { name: 'Connect Gmail' })).toHaveAttribute('href', '/?prompt=Connect%20my%20Gmail%20account')
  })

  it('without a Composio key the Composio section asks for the key and MCP still lists', () => {
    render(<ConnectorDirectory entries={[]} featured={[]} failed={false} composioConfigured={false} />)
    expect(screen.getByText(/Add your Composio key/)).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'MCP servers' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Refresh status' })).not.toBeInTheDocument()
  })

  it('a failed registry server shows Needs attention with the reason', async () => {
    registry.servers = [failedServer]
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    expect(await screen.findByText(/Needs attention: Key rejected/)).toBeInTheDocument()
  })

  it('registry load failure keeps the directory and shows a notice', () => {
    registry.failed = true
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    expect(screen.getByText(/Couldn't load your MCP servers/)).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'MCP servers' })).toBeInTheDocument()
  })

  it('loads status after paint: Connected instead of Connect', async () => {
    stubStatus(['gmail'])
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    await screen.findByRole('heading', { name: 'Connected' })
    expect(screen.queryByRole('link', { name: 'Connect Gmail' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Connected').length).toBeGreaterThan(1)
  })

  it('shows a quiet notice when the catalog fell back', () => {
    render(<ConnectorDirectory entries={entries} featured={featured} failed />)
    expect(screen.getByText(/full connector list is unavailable/)).toBeInTheDocument()
  })

  it('paints a fresh status from the server at once and does not ask again', async () => {
    const fetchMock = vi.fn(async () => Response.json({ connected: [] }))
    vi.stubGlobal('fetch', fetchMock)
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} initialStatus={{ connected: ['gmail'], checkedAt: Date.now(), stale: false }} />)
    expect(screen.getByRole('heading', { name: 'Connected' })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 20))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps showing a stale status while it checks again', async () => {
    stubStatus([])
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} initialStatus={{ connected: ['gmail'], checkedAt: Date.now() - 120_000, stale: true }} />)
    expect(screen.getByRole('heading', { name: 'Connected' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Connected' })).not.toBeInTheDocument())
  })

  it('says when Composio rejected the key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ connected: null, checkedAt: 0, stale: false, problem: 'rejected' })))
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} />)
    expect(await screen.findByText(/Composio rejected your key/)).toBeInTheDocument()
  })

  it('Refresh checks Composio now', async () => {
    const fetchMock = vi.fn(async () => Response.json({ connected: [], checkedAt: Date.now(), stale: false }))
    vi.stubGlobal('fetch', fetchMock)
    render(<ConnectorDirectory entries={entries} featured={featured} failed={false} initialStatus={{ connected: [], checkedAt: Date.now(), stale: false }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Refresh status' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/agentry/connectors/status?refresh=1', expect.anything()))
  })
})
