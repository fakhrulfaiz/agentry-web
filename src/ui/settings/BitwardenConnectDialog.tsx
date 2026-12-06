'use client'

/** Connect Bitwarden (or Vaultwarden): the account's personal API key and master password, sent once and sealed by the API. */
import { Banner } from '@astryxdesign/core/Banner'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { VaultSource } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'

const SERVERS = { com: 'https://vault.bitwarden.com', eu: 'https://vault.bitwarden.eu' } as const

const ERRORS: Record<string, string> = {
  bitwarden_password: 'The master password is wrong.',
  bitwarden_api_key: 'Bitwarden refused the API key. Check the client ID and secret.',
  bitwarden_unreachable: 'Could not reach that Bitwarden server.',
  bitwarden_timeout: 'Bitwarden took too long to answer. Try again.',
}

export function BitwardenConnectDialog({ onClose, onConnected }: { onClose(): void; onConnected(source: VaultSource): void }) {
  const [server, setServer] = useState<'com' | 'eu' | 'self'>('com')
  const [url, setUrl] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const serverUrl = server === 'self' ? url.trim() : SERVERS[server]
  const insecure = server === 'self' && /^http:\/\//i.test(serverUrl)
  const urlOk = server !== 'self' || /^https?:\/\/\S+$/i.test(serverUrl)
  const canSave = !busy && urlOk && clientId.trim() !== '' && clientSecret !== '' && password !== ''

  async function connect() {
    if (!canSave) return
    setBusy(true)
    setError(null)
    try {
      const source = await api.connectBitwarden({ server_url: serverUrl, client_id: clientId.trim(), client_secret: clientSecret, master_password: password })
      setClientSecret('')
      setPassword('')
      onConnected(source)
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      const code = e !== null && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : ''
      setError(ERRORS[code] ?? (e instanceof Error && e.message ? e.message : 'Could not connect. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title="Connect Bitwarden"
      note="Stored encrypted on this server. You will not see it again."
      action={{ label: 'Connect', isLoading: busy, isDisabled: !canSave }}
      isBusy={busy}
      onSubmit={(event) => { event.preventDefault(); void connect() }}
    >
      <VStack gap={3}>
        <Text type="supporting" color="secondary">Use a dedicated account that only sees what your agents should. In Bitwarden: Account settings → Security → Keys → View API key.</Text>
        <RadioList label="Server" value={server} onChange={(v) => setServer(v === 'eu' ? 'eu' : v === 'self' ? 'self' : 'com')}>
          <RadioListItem value="com" label="Bitwarden.com" />
          <RadioListItem value="eu" label="Bitwarden.eu" />
          <RadioListItem value="self" label="Self-hosted (Bitwarden or Vaultwarden)" />
        </RadioList>
        {server === 'self' && (
          <TextInput
            label="Server URL"
            placeholder="https://vault.example.com"
            value={url}
            onChange={setUrl}
            {...(!urlOk && url !== '' ? { status: { type: 'error' as const, message: 'Start with https://' } } : insecure ? { status: { type: 'warning' as const, message: 'http:// is not encrypted. Use it only on this computer or your own network.' } } : {})}
          />
        )}
        <TextInput label="Client ID" placeholder="user.xxxxxxxx-xxxx" value={clientId} onChange={setClientId} />
        <TextInput label="Client secret" type="password" value={clientSecret} onChange={setClientSecret} />
        <TextInput label="Master password" type="password" value={password} onChange={setPassword} />
        {error !== null && <Banner status="error" title="Not connected" description={error} />}
      </VStack>
    </FormDialog>
  )
}
