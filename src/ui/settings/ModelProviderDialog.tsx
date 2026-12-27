'use client'

/** Add or edit one model provider: its key (and endpoint, if custom) and the models the picker offers. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { ModelCheck, ModelCheckResult, ModelKind, ModelProvider, ModelProviderList } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'

const CUSTOM = 'custom'
const KINDS = [{ value: 'chat', label: 'Chat' }, { value: 'decision', label: 'Decision' }, { value: 'embedding', label: 'Embedding' }]
/** Rows shown at once; search narrows a long catalog. */
const SHOWN = 50

const mark = (result: ModelCheckResult) => (result.ok === true ? '✓' : result.ok === false ? '✗' : '?')
/** `Text ✓ · Images ✓ · Tools ✗` */
const summary = (check: ModelCheck) => `Text ${mark(check.text)} · Images ${mark(check.images)} · Tools ${mark(check.tools)}`
/** The reasons of what failed or could not be told, one line each. */
const reasons = (check: ModelCheck) => ([['Text', check.text], ['Images', check.images], ['Tools', check.tools]] as const).flatMap(([name, result]) => (result.ok === true || result.reason === undefined ? [] : [`${name}: ${result.reason}`]))

// The list scrolls by itself, so the dialog stays short and an error at its top stays in view.
const styles = stylex.create({ models: { maxBlockSize: '30dvh', overflowY: 'auto' } })

export function ModelProviderDialog({ provider, list, onClose, onSaved }: {
  /** `null` adds a provider. */
  provider: ModelProvider | null
  list: ModelProviderList
  onClose(): void
  onSaved(): void
}) {
  const [kind, setKind] = useState(provider === null ? '' : provider.custom ? CUSTOM : provider.id)
  const [customId, setCustomId] = useState(provider?.custom ? provider.id : '')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState(provider?.base_url ?? '')
  const [protocol, setProtocol] = useState(provider?.api ?? list.protocols[0] ?? '')
  const [chosen, setChosen] = useState<string[]>(provider?.models.map((model) => model.id) ?? [])
  const [kinds, setKinds] = useState<Record<string, ModelKind>>(provider?.model_kinds ?? {})
  const [sees, setSees] = useState<Record<string, boolean>>(Object.fromEntries((provider?.models ?? []).map((model) => [model.id, model.images === true])))
  const [checks, setChecks] = useState<Record<string, ModelCheck | 'running'>>({})
  const [offered, setOffered] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isCustom = kind === CUSTOM
  const id = isCustom ? customId.trim() : kind
  const connection = {
    ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
    ...(isCustom ? { base_url: baseUrl.trim(), api: protocol } : {}),
  }
  const ready = id !== '' && (!isCustom || baseUrl.trim() !== '')

  const failed = (e: unknown) => {
    if (isSignedOut(e)) return goToLogin()
    setError(e instanceof Error ? e.message : 'Something went wrong. Try again.')
  }

  function pickKind(next: string) {
    setKind(next)
    setOffered([])
    setChosen([])
    setError(null)
  }

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const found = await api.discoverProviderModels(id, connection)
      setOffered(found)
      if (found.length === 0) setError('The provider listed no models. Type a model id below, then Save.')
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(`${e instanceof Error ? e.message : 'The models could not be listed.'} Type a model id below, then Save.`)
    } finally {
      setLoading(false)
    }
  }

  // A model id typed in the search box counts too: when the provider lists none (or the test fails) it is the only way in.
  const typedId = query.trim()
  const toSave = typedId !== '' && !chosen.includes(typedId) ? [...chosen, typedId] : chosen

  async function check(model: string) {
    if (provider === null) return
    setChecks(now => ({ ...now, [model]: 'running' }))
    try {
      const found = await api.checkProviderModel(provider.id, model)
      setChecks(now => ({ ...now, [model]: found }))
      // The server saved image input when the model passed.
      if (found.images.ok === true) setSees(now => ({ ...now, [model]: true }))
    } catch (e) {
      setChecks(({ [model]: _gone, ...rest }) => rest)
      failed(e)
    }
  }

  async function save() {
    if (!ready || toSave.length === 0 || saving) return
    if (provider === null && list.data.some(row => row.id === id)) return setError(`"${id}" is already added. Edit it instead.`)
    setSaving(true)
    setError(null)
    try {
      await api.saveModelProvider(id, { ...connection, models: toSave, kinds: Object.fromEntries(toSave.map(model => [model, kinds[model] ?? 'chat'])),
        images: toSave.filter(model => sees[model] === true),
        no_images: toSave.filter(model => sees[model] === false && provider?.models.find(row => row.id === model)?.images === true),
      })
      onSaved()
    } catch (e) {
      failed(e)
      setSaving(false)
    }
  }

  const needle = query.trim().toLowerCase()
  const all = [...new Set([...chosen, ...offered])]
  const matches = all.filter(model => model.toLowerCase().includes(needle))

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title={provider === null ? 'Add provider' : `Edit ${provider.name}`}
      width={520}
      isBusy={saving}
      action={{ label: 'Save', isLoading: saving, isDisabled: !ready || toSave.length === 0, onClick: save }}
    >
      {error !== null && <Banner status="error" title={error} />}
      {provider === null && (
        <Selector
          label="Provider"
          hasSearch
          options={[
            { value: CUSTOM, label: 'Custom endpoint' },
            ...list.available.filter(row => !list.data.some(added => added.id === row.id)).map(row => ({ value: row.id, label: row.name })),
          ]}
          value={kind || undefined}
          onChange={value => pickKind(value ?? '')}
        />
      )}
      {isCustom && provider === null && <TextInput label="Name" placeholder="my-server" description="Lowercase letters, digits and hyphens." value={customId} onChange={setCustomId} />}
      {isCustom && (
        <>
          <TextInput label="Base URL" placeholder="https://host/v1" value={baseUrl} onChange={setBaseUrl} />
          <Selector label="Protocol" options={list.protocols} value={protocol} onChange={value => setProtocol(value ?? '')} />
        </>
      )}
      {kind !== '' && (
        <>
          <TextInput label="API key" type="password" placeholder={provider?.has_key ? 'Saved — leave empty to keep it' : ''} value={apiKey} onChange={setApiKey} />
          <Button label="Load models" variant="secondary" isLoading={loading} isDisabled={!ready} onClick={() => void load()} />
          <TextInput label="Search or add a model id" value={query} onChange={setQuery} />
          <Text type="supporting" color="secondary">{chosen.length} selected</Text>
          <VStack gap={2} role="group" aria-label="Models" xstyle={styles.models}>
            {matches.slice(0, SHOWN).map(model => {
              const found = checks[model]
              const saved = provider?.models.some(row => row.id === model) === true
              return (
                <VStack key={model} gap={1}>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <StackItem size="fill">
                      <CheckboxInput
                        label={model}
                        value={chosen.includes(model)}
                        onChange={checked => setChosen(now => checked ? [...now, model] : now.filter(row => row !== model))}
                      />
                    </StackItem>
                    {chosen.includes(model) && (
                      <>
                        <Switch label="Sees images" size="sm" value={sees[model] === true} onChange={value => setSees(now => ({ ...now, [model]: value }))} />
                        {saved && <Button label="Check" size="sm" variant="secondary" isLoading={found === 'running'} onClick={() => void check(model)} />}
                        <Selector label={`Kind of ${model}`} isLabelHidden size="sm" width={120} options={KINDS} value={kinds[model] ?? 'chat'} onChange={value => setKinds(now => ({ ...now, [model]: (value ?? 'chat') as ModelKind }))} />
                      </>
                    )}
                  </HStack>
                  {found !== undefined && found !== 'running' && (
                    <VStack gap={0}>
                      <Text type="supporting" color="secondary">{summary(found)}</Text>
                      {reasons(found).map(line => <Text key={line} type="supporting" color="secondary">{line}</Text>)}
                    </VStack>
                  )}
                </VStack>
              )
            })}
          </VStack>
          {matches.length > SHOWN && <Text type="supporting" color="secondary">{matches.length - SHOWN} more. Search to narrow.</Text>}
          {typedId !== '' && !all.includes(typedId) && <Button label={`Add "${typedId}"`} variant="ghost" onClick={() => { setChosen(now => [...now, typedId]); setQuery('') }} />}
        </>
      )}
    </FormDialog>
  )
}
