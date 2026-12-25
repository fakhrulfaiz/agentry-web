'use client'

/** Add-ons: programs that bring chat tools and workflow steps. Switch one on or off, open it, or change its address and key. */
import { ArrowTopRightOnSquareIcon, PlusIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { Addon } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'
import { NameTile } from '@/ui/shared/NameTile'
import { InstallAddons, useInstalls } from '@/ui/plugins/InstallAddons'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

/** What it brings, in a line. */
function brings({ manifest }: Addon): string {
  const steps = manifest.nodes.map((node) => node.title)
  return [
    ...manifest.servers.map((server) => `${server.title || server.label} (chat tools)`),
    ...(steps.length === 0 ? [] : [`${steps.join(', ')} (workflow steps)`]),
  ].join(' · ')
}

export function AddonsPanel() {
  const [addons, setAddons] = useState<Addon[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  /** `'new'`, or the add-on whose address and key are changed. */
  const [editing, setEditing] = useState<'new' | Addon | null>(null)
  const [removing, setRemoving] = useState<Addon | null>(null)

  const refused = useCallback((e: unknown, fallback: string) => {
    if (isSignedOut(e)) goToLogin()
    else setError(e instanceof Error ? e.message : fallback)
  }, [])
  const refresh = useCallback(() => api.listAddons().then((page) => setAddons(page.data), (e: unknown) => refused(e, 'Could not load the add-ons.')), [refused])
  useEffect(() => { void refresh() }, [refresh])
  const { installs, at, install, end, copyToken } = useInstalls(refresh)

  const act = async (id: string, work: () => Promise<unknown>, fallback: string) => {
    setBusy(id)
    setError(null)
    try {
      await work()
      await refresh()
    } catch (e) {
      refused(e, fallback)
    } finally {
      setBusy(null)
    }
  }

  return (
    <VStack gap={4}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Text weight="medium">Add-ons</Text>
        <StackItem size="fill" />
        <Button label="Add an add-on" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => setEditing('new')} />
      </HStack>
      {error !== null && <Banner status="error" title={error} />}
      {addons === null && error === null && <Text type="supporting" color="secondary">Loading add-ons…</Text>}
      {addons?.length === 0 && <Card padding={5}><Text weight="medium">No add-ons yet</Text></Card>}
      {addons !== null && addons.length > 0 && (
        <SettingList label="Add-ons">
          {addons.map((addon) => (
            <SettingRow
              key={addon.id}
              media={<NameTile name={addon.manifest.name} size={32} />}
              title={addon.manifest.name}
              description={brings(addon)}
              control={
                <HStack gap={2} vAlign="center">
                  {addon.enabled && !addon.last_check.ok && <Badge label="Not answering" variant="warning" />}
                  {addon.open_url !== null && addon.enabled && <IconButton label="Open" tooltip="Open" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} size="sm" variant="ghost" href={addon.open_url} target="_blank" rel="noreferrer" />}
                  <Switch label={`${addon.manifest.name} on`} isLabelHidden value={addon.enabled} isDisabled={busy === addon.id} onChange={(enabled) => void act(addon.id, () => api.updateAddon(addon.id, { enabled }), 'Could not change the add-on.')} />
                  <MoreMenu
                    label={`More for ${addon.manifest.name}`}
                    size="sm"
                    alignment="end"
                    items={[
                      { label: 'Check again', onClick: () => void act(addon.id, () => api.checkAddon(addon.id), 'Could not check the add-on.') },
                      { label: 'Address and key', onClick: () => setEditing(addon) },
                      ...(at(addon.address) === undefined ? [] : [{ label: 'Copy sign-in token', onClick: () => void copyToken(addon.address).catch((e: unknown) => refused(e, 'Could not copy the sign-in token.')) }]),
                      { type: 'divider' },
                      { label: 'Remove', variant: 'destructive', onClick: () => setRemoving(addon) },
                    ]}
                  />
                </HStack>
              }
            >
              {addon.enabled && addon.last_check.error !== null && <Banner status="warning" title={addon.last_check.error} />}
            </SettingRow>
          ))}
        </SettingList>
      )}
      {addons !== null && <InstallAddons installs={installs} connected={addons.map((addon) => addon.address)} onInstall={(id) => void install(id)} />}
      {editing !== null && <ConnectionDialog addon={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh() }} />}
      <AlertDialog
        isOpen={removing !== null}
        onOpenChange={(open) => { if (!open) setRemoving(null) }}
        title={`Remove ${removing?.manifest.name ?? ''}?`}
        description={`Agents lose its tools, and workflows with its steps fail.${removing !== null && at(removing.address) !== undefined ? ' Its program stops. What you saved in it stays in Docker.' : ''}`}
        actionLabel="Remove"
        onAction={() => { const gone = removing; setRemoving(null); if (gone) void act(gone.id, async () => { await api.removeAddon(gone.id); await end(gone.address) }, 'Could not remove the add-on.') }}
      />
    </VStack>
  )
}

function ConnectionDialog({ addon, onClose, onSaved }: { addon: Addon | null; onClose(): void; onSaved(): void }) {
  const [address, setAddress] = useState(addon?.address ?? '')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      if (addon === null) await api.addAddon({ address, key })
      else await api.updateAddon(addon.id, { address, ...(key === '' ? {} : { key }) })
      onSaved()
    } catch (e) {
      if (isSignedOut(e)) { goToLogin(); return }
      setError(e instanceof Error ? e.message : 'Could not reach the add-on.')
      setBusy(false)
    }
  }
  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title={addon === null ? 'Add an add-on' : addon.manifest.name}
      action={{ label: addon === null ? 'Add' : 'Save', isLoading: busy, isDisabled: address.trim() === '' || (addon === null && key.trim() === '') }}
      isBusy={busy}
      onSubmit={(event) => { event.preventDefault(); void save() }}
    >
      {error !== null && <Banner status="error" title={error} />}
      <TextInput label="Address" value={address} placeholder="http://127.0.0.1:8765" onChange={setAddress} />
      <TextInput label="Key" type="password" value={key} {...(addon === null ? {} : { placeholder: 'Keep the current key' })} onChange={setKey} />
    </FormDialog>
  )
}
