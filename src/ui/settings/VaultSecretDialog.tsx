'use client'

/**
 * Add or edit a Vault secret: a password or key, or a login (site, username, password). The value and password fields
 * are write-only: editing with them empty keeps the stored one. The username is not secret and is shown.
 */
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
  const [kind, setKind] = useState<'value' | 'login'>(secret?.kind ?? 'value')
  const [value, setValue] = useState('')
  const [site, setSite] = useState(secret?.site ?? '')
  const [username, setUsername] = useState(secret?.username ?? '')
  const [note, setNote] = useState(secret?.note ?? '')
  const [scope, setScope] = useState<'all' | 'some'>(secret === null || secret.agents === 'all' ? 'all' : 'some')
  const [picked, setPicked] = useState<string[]>(secret !== null && secret.agents !== 'all' ? secret.agents : [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nameProblem = isNew && name !== '' && !NAME.test(name) ? 'Use capital letters, digits and _, starting with a letter' : undefined
  const valueProblem = value !== '' && value.trim().length < 4 ? 'At least 4 characters' : undefined
  const login = kind === 'login'
  const secretOk = isNew ? value.trim().length >= 4 : valueProblem === undefined
  const canSave = !busy && NAME.test(name) && (login ? site.trim() !== '' && username.trim() !== '' && secretOk : secretOk) && (scope === 'all' || picked.length > 0)

  async function save() {
    if (!canSave) return
    setBusy(true)
    setError(null)
    const input: VaultSecretInput = { note: note.trim() === '' ? null : note.trim(), agents: scope === 'all' ? 'all' : picked }
    if (login) {
      input.kind = 'login'
      input.site = site.trim()
      input.username = username
      if (value !== '') input.password = value
    } else if (value !== '') input.value = value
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
      title={isNew ? (login ? 'Add login' : 'Add secret') : `Edit ${secret.name}`}
      note={login ? 'The password is never shown again after saving.' : 'The value is never shown again after saving.'}
      action={{ label: 'Save', isLoading: busy, isDisabled: !canSave }}
      isBusy={busy}
      onSubmit={event => { event.preventDefault(); void save() }}
    >
      <VStack gap={3}>
        {isNew && (
          <RadioList label="What is it" value={kind} onChange={v => setKind(v === 'login' ? 'login' : 'value')}>
            <RadioListItem value="value" label="Password or key" />
            <RadioListItem value="login" label="Login" />
          </RadioList>
        )}
        {isNew && (
          <TextInput
            label="Name"
            description="How agents refer to it, like GITHUB_TOKEN."
            value={name}
            onChange={raw => setName(normalizeSecretName(raw))}
            {...(nameProblem === undefined ? {} : { status: { type: 'error' as const, message: nameProblem } })}
          />
        )}
        {login && <TextInput label="Site" description="The website, like news.ycombinator.com. Agents can only type this login there." value={site} onChange={setSite} />}
        {login && <TextInput label="Username" value={username} onChange={setUsername} />}
        <TextInput
          label={login ? 'Password' : 'Value'}
          type="password"
          value={value}
          onChange={setValue}
          {...(isNew ? {} : { placeholder: login ? 'Leave empty to keep it' : 'Leave empty to keep the current value' })}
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
