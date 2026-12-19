'use client'

/**
 * Connect one directory app: Composio (sign in in the browser, through a chat) or an MCP server that runs in the
 * sandbox (its secrets go to the Vault). The choice shows only for an app that has both; Composio is preselected.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { isSignedOut } from '@/api/client'
import { goToLogin } from '@/chat/use-conversation'
import { connectHref } from '@/connectors/catalog'
import type { DirectoryItem, Way } from '@/connectors/directory'
import { connectMcp, disconnectMcp } from '@/connectors/use-registry'
import { FormDialog } from '@/ui/shared/FormDialog'

export function ConnectDialog({ item, onClose, onConnected }: { item: DirectoryItem; onClose(): void; onConnected(): void }) {
  const both = item.ways.length > 1
  const [way, setWay] = useState<Way>(item.ways.includes('composio') ? 'composio' : 'mcp')
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mcp = item.mcp
  const fields = way === 'mcp' && mcp ? mcp.fields : []

  async function submit() {
    if (way === 'composio') {
      window.location.assign(connectHref(item.name))
      return
    }
    if (!mcp) return
    setBusy(true)
    setError(null)
    try {
      // Reconnecting replaces the old server, so its label is free again.
      if (item.registryServerId) await disconnectMcp(item.registryServerId)
      await connectMcp(mcp, values)
      onConnected()
    } catch (e) {
      if (isSignedOut(e)) { goToLogin(); return }
      setError(e instanceof Error ? e.message : 'Could not connect.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title={`Connect ${item.name}`}
      isBusy={busy}
      action={{ label: way === 'composio' ? 'Continue' : 'Connect', isLoading: busy }}
      onSubmit={(e) => { e.preventDefault(); void submit() }}
    >
      <VStack gap={4}>
        {both && (
          <RadioList label="Connect with" value={way} onChange={(v) => setWay(v === 'mcp' ? 'mcp' : 'composio')}>
            <RadioListItem value="composio" label="Connect with Composio" description="Sign in in the browser" />
            <RadioListItem value="mcp" label="Add as MCP server" description="Runs in your sandbox" />
          </RadioList>
        )}
        {fields.map((f) => (
          <TextInput
            key={f.name}
            label={f.label}
            type={f.secret ? 'password' : 'text'}
            value={values[f.name] ?? ''}
            onChange={(v) => setValues((cur) => ({ ...cur, [f.name]: v }))}
            description={f.secret ? 'Stored in the Vault.' : undefined}
          />
        ))}
        {error && <Banner status="error" title={error} />}
      </VStack>
    </FormDialog>
  )
}
