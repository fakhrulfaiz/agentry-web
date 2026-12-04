'use client'

/** Add or edit a Vault secret. The value field is write-only: editing with it empty keeps the stored value. */
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { Banner } from '@astryxdesign/core/Banner'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { VaultSecret, VaultSecretInput } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'

export interface AgentChoice { id: string; name: string }

const NAME = /^[A-Z][A-Z0-9_]{0,63}$/

/** Uppercase and turn spaces and dashes into `_` as the name is typed. */
export function normalizeSecretName(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, '_')
}

export function VaultSecretDialog({ secret, choices, onClose, onSaved }: {
  secret: VaultSecret | null
  choices: readonly AgentChoice[]
  onClose(): void
  onSaved(secret: VaultSecret): void
}) {
  const isNew = secret === null
  const [name, setName] = useState(secret?.name ?? '')
  const [value, setValue] = useState('')
  const [note, setNote] = useState(secret?.note ?? '')
  const [scope, setScope] = useState<'all' | 'some'>(secret === null || secret.agents === 'all' ? 'all' : 'some')
  const [picked, setPicked] = useState<string[]>(secret !== null && secret.agents !== 'all' ? secret.agents : [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nameProblem = isNew && name !== '' && !NAME.test(name) ? 'Use capital letters, digits and _, starting with a letter' : undefined
  const valueProblem = value !== '' && value.trim().length < 4 ? 'At least 4 characters' : undefined
  const canSave = !busy && NAME.test(name) && (isNew ? value.trim().length >= 4 : valueProblem === undefined) && (scope === 'all' || picked.length > 0)

  async function save() {
    if (!canSave) return
    setBusy(true)
    setError(null)
    const input: VaultSecretInput = { note: note.trim() === '' ? null : note.trim(), agents: scope === 'all' ? 'all' : picked }
    if (value !== '') input.value = value
    try {
      const saved = await api.saveVaultSecret(name, input)
      setValue('')
      onSaved(saved)
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(e instanceof Error && e.message ? e.message : 'Could not save the secret. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title={isNew ? 'Add secret' : `Edit ${secret.name}`}
      note="The value is never shown again after saving."
      action={{ label: 'Save', isLoading: busy, isDisabled: !canSave }}
      isBusy={busy}
      onSubmit={event => { event.preventDefault(); void save() }}
    >
      <VStack gap={3}>
        {isNew && (
          <TextInput
            label="Name"
            description="How agents refer to it, like GITHUB_TOKEN."
            value={name}
            onChange={raw => setName(normalizeSecretName(raw))}
            {...(nameProblem === undefined ? {} : { status: { type: 'error' as const, message: nameProblem } })}
          />
        )}
        <TextInput
          label="Value"
          type="password"
          value={value}
          onChange={setValue}
          {...(isNew ? {} : { placeholder: 'Leave empty to keep the current value' })}
          {...(valueProblem === undefined ? {} : { status: { type: 'error' as const, message: valueProblem } })}
        />
        <TextInput label="Note" isOptional description="What it is for; agents see this." value={note} onChange={setNote} />
        <RadioList label="Who may use it" value={scope} onChange={v => setScope(v === 'some' ? 'some' : 'all')}>
          <RadioListItem value="all" label="All agents" />
          <RadioListItem value="some" label="Choose agents" />
        </RadioList>
        {scope === 'some' && (
          <CheckboxList label="Agents" isLabelHidden value={picked} onChange={setPicked} density="compact">
            {choices.map(choice => <CheckboxListItem key={choice.id} value={choice.id} label={choice.name} />)}
          </CheckboxList>
        )}
        {error !== null && <Banner status="error" title="Not saved" description={error} />}
      </VStack>
    </FormDialog>
  )
}
