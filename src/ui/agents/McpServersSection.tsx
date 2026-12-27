'use client'

/**
 * The agent's MCP servers (Tools tab): one row per `mcp` tool with where it connects, Remove, and Add MCP server.
 * Saved agents only.
 */
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Heading } from '@astryxdesign/core/Heading'
import { Banner } from '@astryxdesign/core/Banner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { OAIAgent, OAIToolConfig } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { AddMcpServerDialog } from './AddMcpServerDialog'

interface McpRow { label: string; where: string; vault: string[] }

const REF = /\{\{vault\.([A-Z][A-Z0-9_]*)\}\}/g

/** Where a server is: its host, or the command that runs it. */
export function transportWhere(transport: { type?: string; server_url?: string; command?: string }): string {
  if (transport.type === 'stdio') return `Runs ${transport.command ?? ''}`
  try { return new URL(transport.server_url ?? '').host } catch { return transport.server_url ?? '' }
}

/** The `mcp` tools of an agent as rows: label, host or command, and the Vault names they use. */
export function mcpRows(tools: readonly OAIToolConfig[]): McpRow[] {
  const rows: McpRow[] = []
  for (const tool of tools) {
    if (tool.type !== 'mcp') continue
    const t = (tool.transport ?? {}) as { type?: string; server_url?: string; command?: string; args?: string[]; headers?: Record<string, string>; env?: Record<string, string> }
    const names = new Set<string>()
    for (const v of [...Object.values(t.headers ?? {}), ...Object.values(t.env ?? {})]) for (const m of String(v).matchAll(REF)) names.add(m[1])
    rows.push({ label: String(tool.server_label ?? ''), where: transportWhere(t), vault: [...names] })
  }
  return rows
}

export function McpServersSection({ agentId, tools, onChange }: {
  /** Absent for an agent that is not saved yet. */
  agentId?: string
  tools: readonly OAIToolConfig[]
  onChange(agent: OAIAgent): void
}) {
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const rows = mcpRows(tools)

  async function remove(label: string) {
    if (agentId === undefined) return
    setRemoving(label)
    setError(null)
    try {
      onChange(await api.removeMcpServer(agentId, label))
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(e instanceof Error && e.message ? e.message : 'Could not remove the server. Try again.')
    } finally {
      setRemoving(null)
    }
  }

  return (
    <VStack gap={3}>
      <HStack gap={2} vAlign="center" hAlign="between">
        <VStack gap={0.5}>
          <Heading level={3}>MCP servers</Heading>
        </VStack>
        {agentId !== undefined && <Button label="Add MCP server" icon={<Icon icon={PlusIcon} size="sm" />} variant="secondary" size="sm" onClick={() => setAdding(true)} />}
      </HStack>
      {agentId === undefined && <Text type="supporting" color="secondary">Save the agent first, then add servers.</Text>}
      {error !== null && <Banner status="error" title="Not removed" description={error} />}
      {rows.length > 0 && (
        <SettingList label="MCP servers">
          {rows.map((row) => (
            <SettingRow
              key={row.label}
              title={row.label}
              description={`${row.where}${row.vault.length > 0 ? ` · Uses Vault: ${row.vault.join(', ')}` : ''}`}
              control={<IconButton label="Remove" tooltip="Remove" icon={<Icon icon={TrashIcon} size="sm" />} size="sm" variant="ghost" isLoading={removing === row.label} isDisabled={agentId === undefined || removing !== null} onClick={() => setConfirm(row.label)} />}
            />
          ))}
        </SettingList>
      )}
      <AlertDialog
        isOpen={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Remove server?"
        description={`${confirm ?? ''} is removed from this agent. Vault secrets it used stay in the Vault.`}
        actionLabel="Remove"
        cancelLabel="Cancel"
        onAction={() => { const label = confirm; setConfirm(null); if (label !== null) void remove(label) }}
      />
      {adding && agentId !== undefined && (
        <AddMcpServerDialog agentId={agentId} usedLabels={rows.map((r) => r.label)} onClose={() => setAdding(false)} onAdded={onChange} />
      )}
    </VStack>
  )
}
