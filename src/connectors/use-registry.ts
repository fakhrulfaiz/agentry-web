'use client'

/** Reads the owner's MCP registry and connects or disconnects catalog servers; secrets go to the Vault, the server holds only `{{vault.NAME}}` references. */
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { McpHttpTransport, McpServer, McpStdioTransport, VaultSecret } from '@/api/types'
import type { McpCatalogEntry } from '@/connectors/mcp-catalog'

/** `('context7','api-key')` gives `CONTEXT7_API_KEY`: capitals, digits and _, starting with a letter, as the Vault accepts. */
export function vaultNameFor(entryId: string, fieldName: string): string {
  const name = `${entryId}_${fieldName}`.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return (/^[A-Z]/.test(name) ? name : `MCP_${name}`).slice(0, 64)
}

type RegistryApi = Pick<typeof api, 'listVaultSecrets' | 'saveVaultSecret' | 'createMcpServer' | 'testMcpServerById' | 'deleteMcpServer'>

/** Stores the secrets, creates the server labelled with the entry id, then tests it. */
export async function connectMcp(entry: McpCatalogEntry, values: Record<string, string>, client: RegistryApi = api): Promise<McpServer> {
  for (const f of entry.fields) {
    if ((values[f.name] ?? '').trim() === '') throw new Error(`${f.label} is required.`)
  }
  let taken = new Set<string>()
  try { taken = new Set((await client.listVaultSecrets()).data.map((s: VaultSecret) => s.name)) } catch { /* names only avoid clashes */ }
  const resolved: Record<string, string> = {}
  for (const f of entry.fields) {
    const raw = (values[f.name] ?? '').trim()
    let ref = vaultNameFor(entry.id, f.name)
    for (let n = 2; taken.has(ref); n++) ref = `${vaultNameFor(entry.id, f.name).slice(0, 60)}_${String(n)}`
    taken.add(ref)
    await client.saveVaultSecret(ref, { kind: 'value', value: raw })
    const template = f.template ?? '{value}'
    resolved[f.name] = template.replace('{value}', `{{vault.${ref}}}`)
  }
  const t = entry.transport
  const header = (kind: 'header' | 'env') => Object.fromEntries(entry.fields.filter((f) => f.kind === kind).map((f) => [f.name, resolved[f.name] ?? '']))
  const headers = header('header')
  const env = header('env')
  const transport: McpHttpTransport | McpStdioTransport = t.type === 'http'
    ? { type: 'http', server_url: t.url, ...(Object.keys(headers).length > 0 ? { headers } : {}) }
    : { type: 'stdio', command: t.command, args: t.args, ...(Object.keys(env).length > 0 ? { env } : {}) }
  const server = await client.createMcpServer({ server_label: entry.id, transport, description: entry.summary })
  try { await client.testMcpServerById(server.id) } catch { /* the card shows the last test; a failed call is not fatal */ }
  return server
}

export async function disconnectMcp(serverId: string, client: Pick<typeof api, 'deleteMcpServer'> = api): Promise<void> {
  await client.deleteMcpServer(serverId)
}

export function useRegistry(): { servers: McpServer[]; loading: boolean; failed: boolean; reload(): Promise<void> } {
  const [servers, setServers] = useState<McpServer[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const reload = useCallback(async () => {
    try {
      setServers((await api.listMcpServers()).data ?? [])
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { void reload() }, [reload])
  return { servers, loading, failed, reload }
}
