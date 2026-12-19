'use client'

/** The menu of a connected app's card: Manage tools, Reconnect, Disconnect (an MCP server is deleted after a confirmation). */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { IconButton } from '@astryxdesign/core/IconButton'
import { EllipsisHorizontalIcon } from '@heroicons/react/24/outline'
import { useState } from 'react'
import type { DirectoryItem } from '@/connectors/directory'
import { disconnectMcp } from '@/connectors/use-registry'
import { ConnectorTools } from '@/ui/plugins/ConnectorTools'
import { ConnectDialog } from '@/ui/settings/ConnectDialog'

export function ConnectedMenu({ item, onChanged }: { item: DirectoryItem; onChanged(): void }) {
  const [tools, setTools] = useState(false)
  const [reconnect, setReconnect] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const viaComposio = item.connectedVia.includes('composio') && item.composioSlug !== undefined
  const viaMcp = item.registryServerId !== undefined

  const items = [
    ...(viaComposio ? [{ label: 'Manage tools', onClick: () => setTools(true) }] : []),
    ...(viaMcp ? [{ label: 'Manage MCP tools', href: '/plugins?tab=mcp' }] : []),
    { label: 'Reconnect', onClick: () => setReconnect(true) },
    ...(viaMcp ? [{ label: 'Disconnect', variant: 'destructive' as const, onClick: () => setConfirm(true) }] : []),
  ]

  return (
    <>
      <DropdownMenu
        hasChevron={false}
        alignment="end"
        renderTrigger={(props) => <IconButton {...props} label={`${item.name} options`} icon={<EllipsisHorizontalIcon />} variant="ghost" size="sm" />}
        items={items}
      />
      {tools && item.composioSlug && <ConnectorTools app={item.composioSlug} name={item.name} onClose={() => setTools(false)} />}
      {reconnect && <ConnectDialog item={item} onClose={() => setReconnect(false)} onConnected={() => { setReconnect(false); onChanged() }} />}
      <AlertDialog
        isOpen={confirm}
        onOpenChange={(open) => !open && setConfirm(false)}
        title={`Disconnect ${item.name}?`}
        description={`The ${item.name} MCP server is deleted and removed from the agents that use it.`}
        actionLabel="Disconnect"
        onAction={() => {
          setConfirm(false)
          if (item.registryServerId) void disconnectMcp(item.registryServerId).then(onChanged, onChanged)
        }}
      />
    </>
  )
}
