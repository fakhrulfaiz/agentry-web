import { describe, expect, it } from 'vitest'
import type { McpServer } from '@/api/types'
import { buildDirectory, searchDirectory } from '@/connectors/directory'

const composio = [
  { slug: 'linear', name: 'Linear', category: 'project management', toolCount: 10 },
  { slug: 'gmail', name: 'Gmail', category: 'email', toolCount: 20 },
  { slug: 'stripe', name: 'Stripe', category: 'payments', toolCount: 5 },
]

function server(label: string, ok?: boolean): McpServer {
  return {
    id: `mcp_${label}`, object: 'agent.mcp_server', server_label: label, description: null,
    transport: { type: 'http', server_url: 'https://x' }, allowed_tools: null, required: false, tools: null,
    last_test: ok === undefined ? null : { ok, tools_count: 1, at: 1, ...(ok ? {} : { error: { code: 'unauthorized', message: 'Bad key' } }) },
    created_at: 1, updated_at: 1, used_by: [],
  }
}

describe('connector directory', () => {
  it('merges an app in both catalogs into one item with both ways', () => {
    const d = buildDirectory({ composio, composioConnected: new Set(), registry: [] })
    const all = [...d.connected, ...d.mcp, ...d.composio].filter((i) => i.id === 'linear')
    expect(all).toHaveLength(1)
    expect(all[0]?.ways).toEqual(['composio', 'mcp'])
  })

  it('puts an item in connected when composio status or a registry server says so', () => {
    const d = buildDirectory({ composio, composioConnected: new Set(['linear', 'gmail']), registry: [server('context7')] })
    expect(d.connected.map((i) => i.id).sort()).toEqual(['context7', 'gmail', 'linear'])
    expect(d.connected.find((i) => i.id === 'linear')?.connectedVia).toEqual(['composio'])
  })

  it('matches a registry server to an entry by label', () => {
    const d = buildDirectory({ composio, composioConnected: null, registry: [server('stripe', true), server('linear')] })
    const stripe = d.connected.find((i) => i.id === 'stripe')
    expect(stripe?.registryServerId).toBe('mcp_stripe')
    expect(stripe?.connectedVia).toEqual(['mcp'])
  })

  it('marks problem from last_test failure', () => {
    const d = buildDirectory({ composio, composioConnected: null, registry: [server('stripe', false), server('linear', true)] })
    expect(d.connected.find((i) => i.id === 'stripe')?.problem).toBe('Bad key')
    expect(d.connected.find((i) => i.id === 'linear')?.problem).toBeUndefined()
  })

  it('search covers name, category and summary', () => {
    const d = buildDirectory({ composio, composioConnected: null, registry: [] })
    const all = [...d.mcp, ...d.composio]
    expect(searchDirectory(all, 'GMAIL').map((i) => i.id)).toEqual(['gmail'])
    expect(searchDirectory(all, 'payments').map((i) => i.id)).toEqual(['stripe'])
    expect(searchDirectory(all, 'library documentation').map((i) => i.id)).toEqual(['context7'])
  })

  it('composio section excludes items already shown in connected or mcp', () => {
    const d = buildDirectory({ composio, composioConnected: new Set(['gmail']), registry: [] })
    expect(d.composio.map((i) => i.id)).toEqual([])
    expect(d.mcp.map((i) => i.id)).toContain('linear')
    expect(d.connected.map((i) => i.id)).toEqual(['gmail'])
  })
})
