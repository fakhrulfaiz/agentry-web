'use client'

/** The places a site can go, each with its connection: save or remove the host's token in the Vault. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Link } from '@astryxdesign/core/Link'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState, type FormEvent } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { VaultSecret, VaultSecretList } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { PUBLISH_HOSTS, type PublishHost } from '@/publish/hosts'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function PublishHosts({ vault, hasAgentryLink, onChanged }: {
  vault: VaultSecretList
  /** A site has been published to an Agentry link, so the server has them set up. */
  hasAgentryLink: boolean
  onChanged(): void
}) {
  const [asking, setAsking] = useState<{ host: PublishHost; remove: boolean } | null>(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const open = (host: PublishHost, remove: boolean) => {
    setToken('')
    setError(null)
    setAsking({ host, remove })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const secret = asking?.host.secret
    if (!secret) return
    setBusy(true)
    setError(null)
    try {
      if (asking.remove) await api.deleteVaultSecret(secret)
      else await api.saveVaultSecret(secret, { kind: 'value', value: token.trim(), agents: 'all' })
      setAsking(null)
      onChanged()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const saved = (host: PublishHost): VaultSecret | undefined => vault.data.find((secret) => secret.name === host.secret)

  return (
    <VStack gap={3}>
      {!vault.enabled && <Banner status="warning" title="The Vault is off on this server, so tokens cannot be saved." />}
      <SettingList label="Hosts">
        {PUBLISH_HOSTS.map((host) => {
          const secret = saved(host)
          const ready = host.secret === null ? hasAgentryLink : secret !== undefined
          const state = host.secret === null
            ? hasAgentryLink ? 'In use' : 'Needs AGENTRY_PUBLIC_URL on the API server'
            : secret ? `Connected · token ending ${secret.last4}` : 'Not connected'
          return (
            <SettingRow
              key={host.id}
              media={<StatusDot variant={ready ? 'success' : 'neutral'} label={ready ? 'Ready' : 'Not ready'} />}
              title={host.name}
              description={state}
              control={host.secret === null ? undefined : (
                <HStack gap={1}>
                  <Button label={secret ? 'Replace token' : `Connect ${host.name}`} size="sm" variant="secondary" isDisabled={!vault.enabled} onClick={() => open(host, false)} />
                  {secret && <Button label="Disconnect" size="sm" variant="ghost" onClick={() => open(host, true)} />}
                </HStack>
              )}
            />
          )
        })}
      </SettingList>
      <FormDialog
        isOpen={asking !== null}
        onClose={() => setAsking(null)}
        title={asking === null ? '' : asking.remove ? `Disconnect ${asking.host.name}?` : `Connect ${asking.host.name}`}
        isBusy={busy}
        note={asking?.remove ? 'Sites already online stay up.' : 'Every agent and bot can use this token.'}
        action={asking?.remove
          ? { label: 'Disconnect', variant: 'destructive', isLoading: busy }
          : { label: 'Save token', variant: 'primary', isLoading: busy, isDisabled: token.trim() === '' }}
        onSubmit={(event) => void submit(event)}
      >
        {asking !== null && !asking.remove && (
          <VStack gap={2}>
            <TextInput label="Access token" type="password" autoComplete="off" value={token} onChange={setToken} />
            <Link href={asking.host.tokenUrl!} target="_blank" rel="noopener noreferrer">Create a token on {asking.host.name}</Link>
          </VStack>
        )}
        {asking?.remove && <Text>The token {asking.host.secret} is removed from the Vault.</Text>}
        {error !== null && <Banner status="error" title={error} />}
      </FormDialog>
    </VStack>
  )
}
