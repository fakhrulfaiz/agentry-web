'use client'

/**
 * Add or edit a Vault secret: a password or key, or a login (site, username, password). The value and password fields
 * are write-only: editing with them empty keeps the stored one. The username is not secret and is shown.
 */
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList'
import { Selector } from '@astryxdesign/core/Selector'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { Banner } from '@astryxdesign/core/Banner'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useMemo, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { BitwardenItem, VaultSecret, VaultSecretInput } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'

export interface AgentChoice { id: string; name: string }

const NAME = /^[A-Z][A-Z0-9_]{0,63}$/

/** Uppercase and turn spaces and dashes into `_` as the name is typed. */
export function normalizeSecretName(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, '_')
}

export function VaultSecretDialog({ secret, choices, bitwarden = false, onClose, onSaved }: {
  secret: VaultSecret | null
  /** Bitwarden is connected: offer From Bitwarden. */
  bitwarden?: boolean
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
  const [from, setFrom] = useState<'value' | 'bitwarden'>('value')
  const [items, setItems] = useState<BitwardenItem[] | null>(null)
  const [itemId, setItemId] = useState<string | null>(null)
  const [field, setField] = useState('password')
  const [itemsError, setItemsError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nameProblem = isNew && name !== '' && !NAME.test(name) ? 'Use capital letters, digits and _, starting with a letter' : undefined
  const fromBw = isNew && bitwarden && from === 'bitwarden'
  useEffect(() => {
    if (!fromBw || items !== null) return
    api.listBitwardenItems().then(list => setItems(list.data), () => setItemsError(true))
  }, [fromBw, items])
  const linked = secret?.source === 'bitwarden'
  const shownItems = useMemo(() => (items ?? []).filter(item => kind !== 'login' || item.type === 'login'), [items, kind])
  const item = shownItems.find(row => row.id === itemId) ?? null
  const fieldOptions = [
    { value: 'password', label: 'Password' }, { value: 'username', label: 'Username' }, { value: 'notes', label: 'Notes' }, { value: 'totp', label: 'One-time code' },
    ...(item?.fields ?? []).map(name => ({ value: name, label: name })),
  ]
  function pickItem(id: string | null) {
    setItemId(id)
    const next = shownItems.find(row => row.id === id)
    if (next !== undefined && kind === 'login') {
      setSite(next.site ?? '')
      setUsername(next.username ?? '')
    }
  }
  const valueProblem = value !== '' && value.trim().length < 4 ? 'At least 4 characters' : undefined
  const login = kind === 'login'
  const secretOk = fromBw ? itemId !== null : isNew ? value.trim().length >= 4 : valueProblem === undefined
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
      if (fromBw && itemId !== null) input.source = { kind: 'bitwarden', item_id: itemId, field: 'password' }
      else if (value !== '') input.password = value
    } else if (fromBw && itemId !== null) input.source = { kind: 'bitwarden', item_id: itemId, field }
    else if (value !== '') input.value = value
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
        {isNew && bitwarden && (
          <RadioList label="Where the value comes from" value={from} onChange={v => setFrom(v === 'bitwarden' ? 'bitwarden' : 'value')}>
            <RadioListItem value="value" label="Type a value" />
            <RadioListItem value="bitwarden" label="From Bitwarden" />
          </RadioList>
        )}
        {fromBw && (
          <>
            <Selector
              label="Bitwarden item"
              hasSearch
              placeholder={items === null && !itemsError ? 'Loading…' : 'Choose an item'}
              options={shownItems.map(row => ({ value: row.id, label: [row.name, row.site, row.username].filter(Boolean).join(' · ') }))}
              value={itemId ?? undefined}
              onChange={pickItem}
              {...(itemsError ? { status: { type: 'error' as const, message: 'Could not load the Bitwarden items.' } } : {})}
            />
            {!login && <Selector label="Field" options={fieldOptions} value={field} onChange={v => setField(v ?? 'password')} />}
          </>
        )}
        {linked && <Text type="supporting" color="secondary">This is read from Bitwarden when it is used. To point it at another item, delete it and add it again.</Text>}
        {!fromBw && !linked && <TextInput
          label={login ? 'Password' : 'Value'}
          type="password"
          value={value}
          onChange={setValue}
          {...(isNew ? {} : { placeholder: login ? 'Leave empty to keep it' : 'Leave empty to keep the current value' })}
          {...(valueProblem === undefined ? {} : { status: { type: 'error' as const, message: valueProblem } })}
        />}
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
