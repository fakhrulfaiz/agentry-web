'use client'

/** Settings → Vault → Sources: the Bitwarden connection (connect, refresh, disconnect). */
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Heading } from '@astryxdesign/core/Heading'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowPathIcon, ShieldCheckIcon } from '@heroicons/react/24/outline'
import { useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { VaultSource } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { ago } from '@/ui/sandboxes/overview'
import { IconTile } from '@/ui/shared/IconTile'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { BitwardenConnectDialog } from './BitwardenConnectDialog'

function hostOf(server: string | null): string {
  if (server === null) return ''
  try { return new URL(server).host } catch { return server }
}

export function VaultSources({ source, onChange }: { source: VaultSource | null; onChange(source: VaultSource): void }) {
  const [connecting, setConnecting] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (source === null) return null

  async function run(action: () => Promise<VaultSource | void>, failed: string) {
    setBusy(true)
    setError(null)
    try {
      const next = await action()
      if (next) onChange(next)
      return true
    } catch (e) {
      if (isSignedOut(e)) goToLogin()
      else setError(failed)
      return false
    } finally {
      setBusy(false)
    }
  }

  const description = !source.cli
    ? 'Install the Bitwarden CLI (`bw`) on the Agentry server, then restart the API.'
    : source.connected
      ? `${hostOf(source.server)} · ${source.items ?? 0} items${source.refreshed_at !== null ? ` · refreshed ${ago(source.refreshed_at)}` : ''}`
      : 'Use passwords and keys from your Bitwarden or Vaultwarden account without copying them.'

  return (
    <VStack gap={3}>
      <Heading level={3}>Sources</Heading>
      <SettingList label="Sources">
        <SettingRow
          media={<IconTile icon={ShieldCheckIcon} hue="blue" />}
          title="Bitwarden"
          description={error ?? source.last_error ?? description}
          control={
            !source.cli ? undefined : source.connected ? (
              <HStack gap={1}>
                <IconButton label="Refresh" tooltip="Refresh" icon={<Icon icon={ArrowPathIcon} size="sm" />} size="sm" variant="ghost" isLoading={busy} isDisabled={busy} onClick={() => void run(() => api.refreshBitwarden(), 'Could not refresh. Try again.')} />
                <Button label="Disconnect" size="sm" variant="ghost" isDisabled={busy} onClick={() => setDisconnecting(true)} />
              </HStack>
            ) : (
              <Button label="Connect" size="sm" variant="secondary" onClick={() => setConnecting(true)} />
            )
          }
        />
      </SettingList>
      {(error !== null || source.last_error !== null) && source.connected && (
        <Text type="supporting" color="secondary">Secrets linked to a missing item are left out until it is fixed.</Text>
      )}
      {connecting && <BitwardenConnectDialog onClose={() => setConnecting(false)} onConnected={(next) => { setConnecting(false); onChange(next) }} />}
      <AlertDialog
        isOpen={disconnecting}
        onOpenChange={(open) => !open && setDisconnecting(false)}
        title="Disconnect Bitwarden?"
        description="Secrets linked to Bitwarden stop working until you connect again."
        actionLabel="Disconnect"
        isActionLoading={busy}
        onAction={async () => {
          const ok = await run(async () => { await api.disconnectBitwarden(); return { ...source, connected: false, server: null, items: null, refreshed_at: null, last_error: null } }, 'Could not disconnect. Try again.')
          if (ok) setDisconnecting(false)
        }}
      />
    </VStack>
  )
}
