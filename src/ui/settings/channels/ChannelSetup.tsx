'use client'

/** One platform's credentials, filled in on the page: what is saved, the fields, save and remove. */
import { TrashIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState, type FormEvent } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { ChannelAdapterStatus, ChannelConfigStatus, ChannelSetupField } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { channelOptions, fieldLabel, TELEGRAM_MODES } from './channel-view'

export function ChannelSetup({ adapter, saved, onChanged }: {
  adapter: ChannelAdapterStatus
  saved: ChannelConfigStatus | undefined
  onChanged(): Promise<void>
}) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [credentialMode, setCredentialMode] = useState(adapter.setup?.credential_modes[0]?.label ?? '')
  const [connection, setConnection] = useState('auto')
  const [json, setJson] = useState('')
  const [isEditing, setEditing] = useState(false)
  const [isRemoving, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const schema = adapter.setup
  const isTelegram = adapter.id === 'telegram'
  const showForm = !adapter.configured || isEditing

  function fail(cause: unknown) {
    if (isSignedOut(cause)) return goToLogin()
    setError(cause instanceof SyntaxError ? 'Options must be valid JSON.' : cause instanceof ApiError || cause instanceof Error ? cause.message : 'Could not save. Try again.')
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const options = channelOptions(schema, values, credentialMode, json)
      if (isTelegram) {
        if (connection === 'webhook' && !options['secretToken']) throw new Error('Webhook mode needs a webhook secret token.')
        options['mode'] = connection
      }
      await api.saveChannelConfig(adapter.id, options)
      setValues({})
      setJson('')
      setEditing(false)
      await onChanged()
    } catch (cause) {
      fail(cause)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    setError(null)
    setBusy(true)
    try {
      await api.deleteChannelConfig(adapter.id)
      setRemoving(false)
      await onChanged()
    } catch (cause) {
      setRemoving(false)
      fail(cause)
    } finally {
      setBusy(false)
    }
  }

  function input(field: ChannelSetupField, isRequired: boolean) {
    const set = (value: string) => setValues((current) => ({ ...current, [field.key]: value }))
    const value = values[field.key] ?? ''
    if (field.value_type === 'boolean') {
      return <Switch key={field.key} label={fieldLabel(field.option)} value={value === 'true'} onChange={(on) => set(on ? 'true' : '')} />
    }
    return (
      <TextInput
        key={field.key}
        label={fieldLabel(field.option)}
        type={field.secret ? 'password' : 'text'}
        autoComplete="off"
        description={field.value_type === 'string[]' ? 'Comma-separated' : undefined}
        isRequired={isRequired}
        value={value}
        onChange={set}
      />
    )
  }

  const modeFields = schema?.credential_modes.find((mode) => mode.label === credentialMode)?.fields ?? []

  return (
    <VStack gap={3}>
      <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
        <Heading level={3}>Credentials</Heading>
        {adapter.configured && (
          <HStack gap={2} vAlign="center">
            <Text type="supporting" color="secondary">
              {saved ? (saved.last4 ? `Saved, ending ${saved.last4}` : 'Saved') : 'Set in the API configuration'}
            </Text>
            {!isEditing && <Button label="Replace" size="sm" variant="secondary" onClick={() => setEditing(true)} />}
            {saved && <IconButton label="Remove" tooltip="Remove" icon={<Icon icon={TrashIcon} size="sm" />} size="sm" variant="ghost" onClick={() => setRemoving(true)} />}
          </HStack>
        )}
      </HStack>
      {error !== null && <Banner status="error" title={error} />}
      {showForm && (
        <form onSubmit={(event) => void save(event)}>
          <VStack gap={3} maxWidth={440}>
            {adapter.configured && <Text type="supporting" color="secondary">Saving replaces all saved settings for {adapter.name}.</Text>}
            {schema?.required.map((field) => input(field, true))}
            {schema && schema.credential_modes.length > 0 && (
              <Selector label="Authentication" options={schema.credential_modes.map((mode) => ({ value: mode.label, label: mode.label }))} value={credentialMode} onChange={setCredentialMode} />
            )}
            {modeFields.map((field) => input(field, true))}
            {isTelegram && <Selector label="Connection" options={TELEGRAM_MODES} value={connection} onChange={setConnection} />}
            {schema && schema.optional.length > 0 && (
              <Collapsible trigger="Optional settings" defaultIsOpen={false}>
                <VStack gap={3} paddingBlock={2}>{schema.optional.map((field) => input(field, false))}</VStack>
              </Collapsible>
            )}
            {schema && schema.config.length > 0 && (
              <Collapsible trigger="Advanced" defaultIsOpen={false}>
                <VStack gap={3} paddingBlock={2}>
                  <TextArea label="Additional options (JSON)" description={schema.config.join(', ')} rows={4} value={json} onChange={setJson} />
                </VStack>
              </Collapsible>
            )}
            {!schema && <TextArea label="Adapter options (JSON)" rows={8} value={json} onChange={setJson} isRequired />}
            {schema?.notes && <Text type="supporting" color="secondary">{schema.notes}</Text>}
            <HStack gap={2}>
              <Button type="submit" label="Save and connect" variant="primary" isLoading={busy} isDisabled={busy} />
              {isEditing && <Button label="Cancel" variant="ghost" onClick={() => { setEditing(false); setError(null) }} />}
            </HStack>
          </VStack>
        </form>
      )}
      <AlertDialog
        isOpen={isRemoving}
        onOpenChange={setRemoving}
        title={`Remove ${adapter.name} credentials?`}
        description={`Agentry stops receiving and sending on ${adapter.name}.`}
        actionLabel="Remove"
        onAction={() => void remove()}
        isActionLoading={busy}
      />
    </VStack>
  )
}
