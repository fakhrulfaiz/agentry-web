'use client'

/**
 * Settings → Models: the providers this server can call (OpenRouter, Anthropic, a custom endpoint, …) and which of
 * their models the picker offers. Keys go up when saved and are never read back.
 */
import { availableIds, isOwnModel, modelSelectorOptions } from '@/api/model-options'
import type { ModelOption } from '@/api/types'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import { announceModelsChanged } from '@/api/models-changed'
import type { ModelProvider, ModelProviderList, SideModel } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { pickModel, readModelCookie, writeModelCookie } from '@/ui/chat/model-cookie'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { DesktopRows } from './DesktopRows'
import { ModelProviderDialog } from './ModelProviderDialog'

const CHATS_OWN = 'own'

function summary(provider: ModelProvider): string {
  const count = `${provider.models.length} ${provider.models.length === 1 ? 'model' : 'models'}`
  return [count, ...(provider.has_key ? ['key saved'] : []), ...(provider.error ? [provider.error] : [])].join(' · ')
}

export function ModelsPage() {
  const [list, setList] = useState<ModelProviderList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<ModelProvider | 'new' | null>(null)
  const [removing, setRemoving] = useState<ModelProvider | null>(null)
  const [busy, setBusy] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [models, setModels] = useState<ModelOption[] | null>(null)
  const [defaultModel, setDefaultModel] = useState('')
  const [modelError, setModelError] = useState<string | null>(null)
  /** Null while loading, and with an API that has no such choice. */
  const [side, setSide] = useState<SideModel | null>(null)
  const [sideError, setSideError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.listModelProviders().then(
      next => { if (live) { setList(next); setError(null) } },
      e => { if (isSignedOut(e)) goToLogin(); else if (live) setError(e instanceof Error ? e.message : 'Reload to try again.') },
    )
    return () => { live = false }
  }, [version])

  useEffect(() => {
    let live = true
    api.models().then(
      next => {
        if (!live) return
        setModels(next)
        setDefaultModel(pickModel(availableIds(next), readModelCookie()))
        setModelError(null)
      },
      e => {
        if (isSignedOut(e)) return goToLogin()
        if (live) { setModels([]); setModelError(e instanceof Error ? e.message : 'Could not load models.') }
      },
    )
    return () => { live = false }
  }, [version])

  useEffect(() => {
    let live = true
    api.sideModel().then(next => { if (live) setSide(next) }, () => undefined)
    return () => { live = false }
  }, [version])

  async function changeSide(value: string) {
    if (side === null) return
    const before = side
    const model = value === CHATS_OWN ? null : value
    setSide({ ...side, model })
    setSideError(null)
    try {
      setSide(await api.setSideModel(model))
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setSide(before)
      setSideError(e instanceof Error ? e.message : 'Could not save.')
    }
  }

  function changeDefault(value: string) {
    setDefaultModel(value)
    writeModelCookie(value)
  }

  async function remove() {
    if (removing === null || busy) return
    setBusy(true)
    try {
      await api.deleteModelProvider(removing.id)
      setRemoving(null)
      setVersion(v => v + 1)
      announceModelsChanged()
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setRemoveError(e instanceof Error ? e.message : 'Could not remove the provider.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <VStack gap={4} padding={4} width="100%" maxWidth={720}>
      <HStack hAlign="between" vAlign="center" gap={2}>
        <Heading level={2}>Models</Heading>
        {list?.can_configure === true && <Button label="Add provider" icon={<Icon icon={PlusIcon} size="sm" />} variant="primary" onClick={() => setEditing('new')} />}
      </HStack>
      <DesktopRows label="This computer" rows={[{ action: 'model-key', title: 'Model key', button: 'Open' }]} />
      {error !== null && <Banner status="error" title="Could not load model providers" description={error} />}
      <Card padding={4}>
        <VStack gap={3}>
          <Heading level={3}>Default model</Heading>
          <Selector
            label="Default model"
            options={modelSelectorOptions(models ?? [], defaultModel || null)}
            value={defaultModel}
            onChange={changeDefault}
            isLoading={models === null}
            isDisabled={models !== null && models.length === 0}
            status={modelError ? { type: 'error', message: modelError } : undefined}
            width="100%"
          />
          <Text type="supporting" color="secondary">Used for new chats and new bots.</Text>
        </VStack>
      </Card>
      {side !== null && (
        <Card padding={4}>
          <VStack gap={3}>
            <Heading level={3}>Side jobs</Heading>
            <Selector
              label="Model for side jobs"
              options={[{ value: CHATS_OWN, label: 'Same model as the chat' }, ...modelSelectorOptions((models ?? []).filter(model => !isOwnModel(model.id)), side.model)]}
              value={side.model ?? CHATS_OWN}
              onChange={value => { if (value != null) void changeSide(value) }}
              isLoading={models === null}
              isDisabled={!side.can_configure}
              status={sideError === null ? undefined : { type: 'error', message: sideError }}
              width="100%"
            />
            <Text type="supporting" color="secondary">Used for chat titles and learning, in everybody’s chats.</Text>
          </VStack>
        </Card>
      )}
      {list !== null && list.data.length === 0 && <Text type="supporting">No providers added.</Text>}
      {list !== null && list.data.length > 0 && (
        <SettingList label="Providers">
          {list.data.map(provider => (
            <SettingRow
              key={provider.id}
              title={provider.name}
              description={summary(provider)}
              control={list.can_configure && provider.managed !== true && (
                <HStack gap={1}>
                  <IconButton label={`Edit ${provider.name}`} tooltip="Edit" variant="ghost" size="sm" icon={<Icon icon={PencilSquareIcon} size="sm" />} onClick={() => setEditing(provider)} />
                  <IconButton label={`Remove ${provider.name}`} tooltip="Remove" variant="ghost" size="sm" icon={<Icon icon={TrashIcon} size="sm" />} onClick={() => { setRemoveError(null); setRemoving(provider) }} />
                </HStack>
              )}
            />
          ))}
        </SettingList>
      )}
      {editing !== null && list !== null && (
        <ModelProviderDialog
          provider={editing === 'new' ? null : editing}
          list={list}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); setVersion(v => v + 1); announceModelsChanged() }}
        />
      )}
      <AlertDialog
        isOpen={removing !== null}
        onOpenChange={open => !open && setRemoving(null)}
        title="Remove provider?"
        description={removeError ?? `Remove ${removing?.name ?? ''}? Chats and agents using its models stop working until you choose another model.`}
        actionLabel="Remove"
        onAction={remove}
        isActionLoading={busy}
      />
    </VStack>
  )
}
