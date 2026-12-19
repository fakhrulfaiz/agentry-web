/** Curated MCP servers the Connectors directory offers; each verified against the vendor's own documentation (2026-12-19). */

export interface McpCatalogField {
  /** The header name (kind header) or environment variable (kind env). */
  name: string
  label: string
  kind: 'header' | 'env'
  secret: boolean
  /** How the typed value is sent, `{value}` standing for it, e.g. `Bearer {value}`. */
  template?: string
}

export interface McpCatalogEntry {
  /** Also the registry `server_label` of a connected server. */
  id: string
  name: string
  category: string
  summary: string
  /** The same app's Composio slug, so it shows once. */
  composioSlug?: string
  transport: { type: 'http'; url: string } | { type: 'stdio'; command: string; args: string[] }
  fields: McpCatalogField[]
}

export const MCP_CATALOG: readonly McpCatalogEntry[] = [
  {
    // https://github.com/upstash/context7 : endpoint, Authorization: Bearer key
    id: 'context7',
    name: 'Context7',
    category: 'developer tools',
    summary: 'Up-to-date library documentation for coding agents',
    transport: { type: 'http', url: 'https://mcp.context7.com/mcp' },
    fields: [{ name: 'Authorization', label: 'Context7 API key', kind: 'header', secret: true, template: 'Bearer {value}' }],
  },
  {
    // https://docs.stripe.com/mcp : agent API key as Bearer token
    id: 'stripe',
    name: 'Stripe',
    category: 'payments',
    summary: 'Customers, invoices, subscriptions and Stripe docs',
    composioSlug: 'stripe',
    transport: { type: 'http', url: 'https://mcp.stripe.com' },
    fields: [{ name: 'Authorization', label: 'Stripe agent API key', kind: 'header', secret: true, template: 'Bearer {value}' }],
  },
  {
    // https://linear.app/docs/mcp : API key in Authorization: Bearer
    id: 'linear',
    name: 'Linear',
    category: 'project management',
    summary: 'Issues, projects and comments',
    composioSlug: 'linear',
    transport: { type: 'http', url: 'https://mcp.linear.app/mcp' },
    fields: [{ name: 'Authorization', label: 'Linear API key', kind: 'header', secret: true, template: 'Bearer {value}' }],
  },
  {
    // https://neon.com/docs/ai/neon-mcp-server : API key as Bearer header
    id: 'neon',
    name: 'Neon',
    category: 'databases',
    summary: 'Postgres projects, branches and queries',
    composioSlug: 'neon',
    transport: { type: 'http', url: 'https://mcp.neon.tech/mcp' },
    fields: [{ name: 'Authorization', label: 'Neon API key', kind: 'header', secret: true, template: 'Bearer {value}' }],
  },
  {
    // https://github.com/makenotion/notion-mcp-server : npx command, NOTION_TOKEN (upstream says no longer actively maintained)
    id: 'notion',
    name: 'Notion',
    category: 'documents',
    summary: 'Pages and databases through an integration token',
    composioSlug: 'notion',
    transport: { type: 'stdio', command: 'npx', args: ['-y', '@notionhq/notion-mcp-server'] },
    fields: [{ name: 'NOTION_TOKEN', label: 'Notion integration token', kind: 'env', secret: true }],
  },
]
