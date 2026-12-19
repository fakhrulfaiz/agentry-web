/** Merges the Composio catalog, the curated MCP catalog and the owner's MCP registry into one directory; pure. */
import type { McpServer } from '@/api/types'
import { categoryLabel, type CatalogEntry } from '@/connectors/catalog'
import { MCP_CATALOG, type McpCatalogEntry } from '@/connectors/mcp-catalog'

export type Way = 'composio' | 'mcp'

export interface DirectoryItem {
  id: string
  name: string
  category: string
  summary?: string
  ways: Way[]
  composioSlug?: string
  mcp?: McpCatalogEntry
  connectedVia: Way[]
  registryServerId?: string
  problem?: string
}

export interface DirectoryInput {
  composio: CatalogEntry[]
  /** Slugs connected in Composio; null when unknown. */
  composioConnected: ReadonlySet<string> | null
  registry: readonly McpServer[]
}

export interface Directory {
  connected: DirectoryItem[]
  mcp: DirectoryItem[]
  composio: DirectoryItem[]
}

export function buildDirectory({ composio, composioConnected, registry }: DirectoryInput): Directory {
  const byLabel = new Map(registry.map((s) => [s.server_label, s]))
  const composioBySlug = new Map(composio.map((c) => [c.slug, c]))
  const usedSlugs = new Set<string>()
  const items: DirectoryItem[] = []

  for (const entry of MCP_CATALOG) {
    const slug = entry.composioSlug
    const known = slug !== undefined && composioBySlug.has(slug)
    if (known && slug) usedSlugs.add(slug)
    const server = byLabel.get(entry.id)
    const viaComposio = known && slug !== undefined && composioConnected?.has(slug) === true
    const failed = server?.last_test && !server.last_test.ok ? server.last_test : null
    items.push({
      id: entry.id,
      name: entry.name,
      category: entry.category,
      summary: entry.summary,
      ways: known ? ['composio', 'mcp'] : ['mcp'],
      ...(known && slug ? { composioSlug: slug } : {}),
      mcp: entry,
      connectedVia: [...(viaComposio ? (['composio'] as Way[]) : []), ...(server ? (['mcp'] as Way[]) : [])],
      ...(server ? { registryServerId: server.id } : {}),
      ...(failed ? { problem: failed.error?.message ?? 'The last test failed.' } : {}),
    })
  }

  const connected = items.filter((i) => i.connectedVia.length > 0)
  const mcp = items.filter((i) => i.connectedVia.length === 0)
  const shown = new Set(connected.map((i) => i.composioSlug).filter((s): s is string => Boolean(s)))

  const composioItems: DirectoryItem[] = []
  for (const c of composio) {
    const isConnected = composioConnected?.has(c.slug) === true
    if (usedSlugs.has(c.slug)) continue
    const item: DirectoryItem = {
      id: c.slug,
      name: c.name,
      category: c.category,
      ways: ['composio'],
      composioSlug: c.slug,
      connectedVia: isConnected ? ['composio'] : [],
    }
    if (isConnected) connected.push(item)
    else if (!shown.has(c.slug)) composioItems.push(item)
  }
  return { connected, mcp, composio: composioItems }
}

export function searchDirectory(items: DirectoryItem[], query: string): DirectoryItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return items
  return items.filter((i) =>
    [i.name, i.id, i.category, categoryLabel(i.category), i.summary ?? ''].some((v) => v.toLowerCase().includes(q)),
  )
}
