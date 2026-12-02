'use client'

import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { ChannelAdapterStatus, ChannelBinding, ChannelConfigList, ChannelPairCode, OAIAgent } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'

function failure(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Could not load channel settings.'
}

export function ChannelsPage({ isAdmin }: { isAdmin: boolean }) {
  const [adapters, setAdapters] = useState<ChannelAdapterStatus[]>([])
  const [bindings, setBindings] = useState<ChannelBinding[]>([])
  const [agents, setAgents] = useState<OAIAgent[]>([])
  const [config, setConfig] = useState<ChannelConfigList | null>(null)
  const [provider, setProvider] = useState('telegram')
  const [agentId, setAgentId] = useState('agentry')
  const [pairedAgentName, setPairedAgentName] = useState('Agentry')
  const [editing, setEditing] = useState<ChannelAdapterStatus | null>(null)
  const [optionsText, setOptionsText] = useState('{}')
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({})
  const [credentialMode, setCredentialMode] = useState('')
  const [telegram, setTelegram] = useState({ botToken: '', secretToken: '', userName: '', mode: 'auto' })
  const [pair, setPair] = useState<ChannelPairCode | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    try {
      const [catalog, channels, settings, agentList] = await Promise.all([api.channelCatalog(), api.listChannels(), api.channelConfig(), api.listAgents()])
      setAdapters(catalog.data)
      setBindings(channels.data)
      setConfig(settings)
      setAgents(agentList.data)
      if (agentList.data.length > 0 && !agentList.data.some((agent) => agent.id === agentId)) setAgentId(agentList.data[0]!.id)
      if (!catalog.data.some((item) => item.id === provider && item.enabled)) {
        setProvider(catalog.data.find((item) => item.enabled && item.can_receive_messages)?.id ?? '')
      }
    } catch (cause) {
      if (isSignedOut(cause)) return goToLogin()
      setError(failure(cause))
    }
  }

  useEffect(() => { void load() }, [])

  async function pairDevice() {
    setBusy(true)
    setError(null)
    try {
      const selectedAgent = agents.find((agent) => agent.id === agentId)
      setPair(await api.createChannelPairCode(provider, agentId))
      setPairedAgentName(selectedAgent?.name ?? (agentId === 'agentry' ? 'Agentry' : agentId))
    } catch (cause) {
      if (isSignedOut(cause)) return goToLogin()
      setError(failure(cause))
    } finally {
      setBusy(false)
    }
  }

  async function unlink(id: string) {
    setBusy(true)
    setError(null)
    try {
      await api.unlinkChannel(id)
      setBindings((current) => current.filter((binding) => binding.id !== id))
    } catch (cause) {
      if (isSignedOut(cause)) return goToLogin()
      setError(failure(cause))
    } finally {
      setBusy(false)
    }
  }

  async function saveConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    setBusy(true)
    setError(null)
    try {
      let options: Record<string, unknown>
      if (editing.id === 'telegram') {
        if (!telegram.botToken.trim()) throw new Error('Enter the Telegram bot token.')
        if (telegram.mode === 'webhook' && !telegram.secretToken.trim()) throw new Error('Webhook mode requires a Telegram secret token.')
        options = {
          botToken: telegram.botToken.trim(),
          ...(telegram.secretToken.trim() ? { secretToken: telegram.secretToken.trim() } : {}),
          ...(telegram.userName.trim() ? { userName: telegram.userName.trim() } : {}),
          mode: telegram.mode,
        }
      } else {
        const schema = editing.setup
        if (!schema) {
          const parsed: unknown = JSON.parse(optionsText)
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Enter adapter options as a JSON object.')
          options = parsed as Record<string, unknown>
        } else {
          const mode = schema.credential_modes.find((item) => item.label === credentialMode)
          const required = [...schema.required, ...(mode?.fields ?? [])]
          const missing = required.find((field) => !(fieldValues[field.key] ?? '').trim())
          if (missing) throw new Error(`Enter ${missing.description.toLowerCase()}`)
          options = {}
          for (const field of [...required, ...schema.optional]) {
            const raw = (fieldValues[field.key] ?? '').trim()
            if (!raw) continue
            options[field.option] = field.value_type === 'boolean' ? raw.toLowerCase() === 'true'
              : field.value_type === 'number' ? Number(raw)
                : field.value_type === 'string[]' ? raw.split(',').map((value) => value.trim()).filter(Boolean)
                  : raw
          }
          const parsed: unknown = JSON.parse(optionsText || '{}')
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Advanced options must be a JSON object.')
          Object.assign(options, parsed)
        }
      }
      await api.saveChannelConfig(editing.id, options)
      setEditing(null)
      setOptionsText('{}')
      await load()
    } catch (cause) {
      if (isSignedOut(cause)) return goToLogin()
      setError(cause instanceof SyntaxError ? 'Adapter options must be valid JSON.' : cause instanceof ApiError ? cause.message : cause instanceof Error ? cause.message : failure(cause))
    } finally {
      setBusy(false)
    }
  }

  async function removeConfig(adapter: ChannelAdapterStatus) {
    setBusy(true)
    setError(null)
    try {
      await api.deleteChannelConfig(adapter.id)
      await load()
    } catch (cause) {
      if (isSignedOut(cause)) return goToLogin()
      setError(failure(cause))
    } finally {
      setBusy(false)
    }
  }

  const pairable = adapters.filter((adapter) => adapter.enabled && adapter.can_receive_messages)
  return (
    <VStack gap={5} padding={4} width="100%" maxWidth={900}>
      <VStack gap={1}>
        <Heading level={1}>Channels</Heading>
        <Text>Connect Agentry to messaging platforms and event sources supported by Chat SDK.</Text>
        <Text type="supporting">{isAdmin ? 'Configure platform credentials here. The API checks admin access when you save; credentials are encrypted and never shown again.' : 'Ask an Agentry admin to configure platform credentials.'}</Text>
      </VStack>
      {error && <Text type="supporting" role="alert">{error}</Text>}
      <Card padding={5}>
        <VStack gap={3}>
          <Heading level={2}>Connect a chat</Heading>
          <Text>Choose a configured platform and the agent this account should talk to. Agentry keeps one chat session per paired account. Send <code>/pair CODE</code> in a direct message; for issue and event sources, mention the bot and include the code in the thread. Codes expire after 10 minutes.</Text>
          <HStack gap={3} align="end">
            <Selector label="Platform" options={pairable.map((item) => ({ value: item.id, label: item.name }))} value={provider} onChange={setProvider} isDisabled={pairable.length === 0} />
            <Selector label="Agent" description="New chats from this account will use this agent." options={agents.map((agent) => ({ value: agent.id, label: agent.name ?? agent.id, description: agent.description }))} value={agentId} onChange={setAgentId} isDisabled={agents.length === 0} />
            <Button label="Create pairing code" onClick={pairDevice} isDisabled={!provider || busy} />
          </HStack>
          {pairable.length === 0 && <Text type="supporting">No messaging adapters are configured. Add credentials on a platform card below to enable one.</Text>}
          {pair && <Text type="supporting" role="status">{pair.provider}: <strong>{pair.code}</strong> · chats will use {pairedAgentName} · expires {new Date(pair.expires_at * 1000).toLocaleTimeString()}</Text>}
        </VStack>
      </Card>
      <VStack gap={3}>
        <Heading level={2}>Supported platforms</Heading>
        {adapters.map((adapter) => (
          <Card key={adapter.id} padding={4}>
            <HStack gap={3} align="center" justify="between">
              <VStack gap={1}>
                <Heading level={3}>{adapter.name}</Heading>
                <Text type="supporting">{adapter.category === 'source' ? 'Event source' : adapter.category === 'web' ? 'Browser chat' : 'Messaging'} · {adapter.configured ? 'Configured' : 'Not configured'} · {adapter.enabled ? 'Enabled' : 'Disabled'}</Text>
                <Text type="supporting">{adapter.category === 'source' ? 'Mention and event threads' : adapter.category === 'web' ? 'Browser chat transport' : 'Direct messages and mentions'}{adapter.can_reply ? ' · Can reply' : ''}</Text>
                {config?.data.some((item) => item.provider === adapter.id) && <Text type="supporting">Dashboard credentials saved{config.data.find((item) => item.provider === adapter.id)?.last4 ? ` · ending ${config.data.find((item) => item.provider === adapter.id)?.last4}` : ''}</Text>}
              </VStack>
              <HStack gap={2} align="center">
                {isAdmin && config?.secrets_enabled && <Button label={adapter.configured ? 'Configure' : 'Add credentials'} onClick={() => { setEditing(adapter); setOptionsText('{}'); setFieldValues({}); setCredentialMode(adapter.setup?.credential_modes[0]?.label ?? ''); setTelegram({ botToken: '', secretToken: '', userName: '', mode: 'auto' }) }} variant="secondary" />}
                {isAdmin && config?.data.some((item) => item.provider === adapter.id) && <Button label="Remove credentials" onClick={() => void removeConfig(adapter)} isDisabled={busy} variant="ghost" />}
                <Button label="Setup guide" href={adapter.setup_url} target="_blank" rel="noreferrer" variant="secondary" />
              </HStack>
            </HStack>
          </Card>
        ))}
      </VStack>
      <FormDialog
        isOpen={editing !== null}
        onClose={() => { if (!busy) setEditing(null) }}
        title={`Configure ${editing?.name ?? 'channel'}`}
        subtitle="Credentials are encrypted server-side and cannot be read back. Saving applies the adapter immediately."
        note={editing?.id === 'telegram' ? 'Choose polling for a local test. Webhook mode needs a public HTTPS endpoint and a secret token.' : editing?.setup?.notes ?? 'Credentials are encrypted and applied immediately after saving.'}
        action={{ label: 'Save and connect', isLoading: busy, isDisabled: busy }}
        isBusy={busy}
        onSubmit={(event) => { void saveConfig(event) }}
      >
        {editing?.id === 'telegram' ? (
          <VStack gap={3}>
            <TextInput label="Bot token" type="password" autoComplete="off" value={telegram.botToken} onChange={(botToken) => setTelegram((current) => ({ ...current, botToken }))} isRequired />
            <TextInput label="Webhook secret token" type="password" autoComplete="off" description="Required for webhook mode; leave blank for polling." value={telegram.secretToken} onChange={(secretToken) => setTelegram((current) => ({ ...current, secretToken }))} isOptional />
            <TextInput label="Bot username" description="Optional; omit the @." value={telegram.userName} onChange={(userName) => setTelegram((current) => ({ ...current, userName }))} isOptional />
            <Selector label="Connection mode" description="Polling works from localhost. Webhook needs a public HTTPS URL." options={[{ value: 'auto', label: 'Automatic', description: 'Use an existing webhook, or polling when none is set.' }, { value: 'polling', label: 'Polling', description: 'Best for local development; clears any configured webhook.' }, { value: 'webhook', label: 'Webhook', description: 'For a publicly reachable HTTPS endpoint.' }]} value={telegram.mode} onChange={(mode) => setTelegram((current) => ({ ...current, mode }))} />
          </VStack>
        ) : editing?.setup ? (
          <VStack gap={3}>
            {editing.setup.required.map((field) => <TextInput key={field.key} label={field.description} type={field.secret ? 'password' : 'text'} autoComplete="off" value={fieldValues[field.key] ?? ''} onChange={(value) => setFieldValues((current) => ({ ...current, [field.key]: value }))} isRequired />)}
            {editing.setup.credential_modes.length > 0 && <Selector label="Authentication" description="Choose one credential method for this adapter." options={editing.setup.credential_modes.map((mode) => ({ value: mode.label, label: mode.label }))} value={credentialMode} onChange={setCredentialMode} />}
            {editing.setup.credential_modes.find((mode) => mode.label === credentialMode)?.fields.map((field) => <TextInput key={field.key} label={field.description} type={field.secret ? 'password' : 'text'} autoComplete="off" value={fieldValues[field.key] ?? ''} onChange={(value) => setFieldValues((current) => ({ ...current, [field.key]: value }))} isRequired />)}
            {editing.setup.optional.length > 0 && <details><summary>Optional settings</summary><VStack gap={3}>{editing.setup.optional.map((field) => <TextInput key={field.key} label={field.description} type={field.secret ? 'password' : 'text'} autoComplete="off" value={fieldValues[field.key] ?? ''} onChange={(value) => setFieldValues((current) => ({ ...current, [field.key]: value }))} isOptional />)}</VStack></details>}
            {editing.setup.config.length > 0 && <details><summary>Advanced options</summary><VStack gap={2}><Text type="supporting">Optional adapter constructor options: {editing.setup.config.join(', ')}.</Text><TextArea label="Additional options (JSON)" isOptional rows={5} value={optionsText} onChange={setOptionsText} /></VStack></details>}
          </VStack>
        ) : <TextArea label="Adapter options (JSON)" description="This adapter does not publish form metadata. Enter the options accepted by its factory." rows={10} value={optionsText} onChange={setOptionsText} isRequired />}
      </FormDialog>
      <VStack gap={3}>
        <Heading level={2}>Paired accounts</Heading>
        {bindings.length === 0 ? <Text type="supporting">No accounts are paired.</Text> : bindings.map((binding) => (
          <Card key={binding.id} padding={4}>
            <HStack gap={3} align="center" justify="between">
              <VStack gap={1}>
                <Heading level={3}>{adapters.find((adapter) => adapter.id === binding.provider)?.name ?? binding.provider}</Heading>
                <Text type="supporting">Account {binding.platform_user_id} · agent {agents.find((agent) => agent.id === binding.agent_id)?.name ?? (binding.agent_id === 'agentry' || binding.agent_id === null ? 'Agentry' : binding.agent_id)}{binding.session_id ? ` · chat ${binding.session_id}` : ''}</Text>
              </VStack>
              <Button label="Unlink" onClick={() => void unlink(binding.id)} isDisabled={busy} variant="secondary" />
            </HStack>
          </Card>
        ))}
      </VStack>
    </VStack>
  )
}
