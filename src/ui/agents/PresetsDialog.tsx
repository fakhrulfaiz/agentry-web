'use client'

/**
 * Your presets and the shipped ones. Shipped presets are read-only; your own can be renamed, given a new
 * line of help, or deleted (agents that follow a deleted preset fall back to Standard and keep their changes).
 */
import { PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { tokenWords } from '@/agents/capabilities'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AgentPreset } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function PresetsDialog({ isOpen, onClose }: { isOpen: boolean; onClose(): void }) {
  const [presets, setPresets] = useState<AgentPreset[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<AgentPreset | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [deleting, setDeleting] = useState<AgentPreset | null>(null)
  const [busy, setBusy] = useState(false)

  const fail = useCallback((err: unknown, fallback: string) => {
    if (isSignedOut(err)) return goToLogin()
    setError(err instanceof ApiError ? err.message : fallback)
  }, [])
  const load = useCallback(async () => {
    try {
      setPresets((await api.listPresets()).data)
      setError(null)
    } catch (err) {
      setPresets((cur) => cur ?? [])
      fail(err, 'Could not load presets.')
    }
  }, [fail])
  useEffect(() => {
    if (isOpen) void load()
  }, [isOpen, load])

  async function saveRename() {
    if (!renaming || !name.trim()) return
    setBusy(true)
    try {
      await api.updatePreset(renaming.id, { name: name.trim(), description: description.trim() })
      setRenaming(null)
      await load()
    } catch (err) {
      fail(err, 'Could not save the preset.')
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    if (!deleting) return
    try {
      await api.deletePreset(deleting.id)
      setDeleting(null)
      await load()
    } catch (err) {
      setDeleting(null)
      fail(err, 'Could not delete the preset.')
    }
  }

  const mine = (presets ?? []).filter((p) => !p.shipped)
  const shipped = (presets ?? []).filter((p) => p.shipped)
  const row = (p: AgentPreset) => (
    <SettingRow
      key={p.id}
      title={p.name}
      description={`${p.description} ${tokenWords(p.estimated_tokens)[0].toUpperCase()}${tokenWords(p.estimated_tokens).slice(1)}.`}
      control={
        p.shipped ? undefined : (
          <HStack gap={1}>
            <IconButton label="Rename" tooltip="Rename" icon={<Icon icon={PencilIcon} size="sm" />} size="sm" variant="ghost" onClick={() => { setRenaming(p); setName(p.name); setDescription(p.description) }} />
            <IconButton label="Delete" tooltip="Delete" icon={<Icon icon={TrashIcon} size="sm" />} size="sm" variant="ghost" onClick={() => setDeleting(p)} />
          </HStack>
        )
      }
    />
  )
  return (
    <>
      <FormDialog isOpen={isOpen} onClose={onClose} title="Presets" width={640} action={{ label: 'Close', onClick: onClose }} hideCancel>
        <VStack gap={4}>
          {error !== null && <Banner status="error" title={error} />}
          {presets === null ? <Text type="supporting" color="secondary">Loading…</Text> : (
            <>
              <VStack gap={2}>
                <Text weight="medium">Yours</Text>
                {mine.length === 0 ? <Text type="supporting" color="secondary">None yet.</Text> : <SettingList label="Your presets">{mine.map(row)}</SettingList>}
              </VStack>
              <VStack gap={2}>
                <Text weight="medium">Shipped</Text>
                <SettingList label="Shipped presets">{shipped.map(row)}</SettingList>
              </VStack>
            </>
          )}
        </VStack>
      </FormDialog>
      <FormDialog
        isOpen={renaming !== null}
        onClose={() => setRenaming(null)}
        title="Rename preset"
        isBusy={busy}
        action={{ label: 'Save', isLoading: busy, isDisabled: !name.trim() }}
        onSubmit={(e) => { e.preventDefault(); void saveRename() }}
      >
        <VStack gap={3}>
          <TextInput label="Name" value={name} onChange={setName} isRequired />
          <TextInput label="One line" value={description} onChange={setDescription} />
        </VStack>
      </FormDialog>
      <AlertDialog
        isOpen={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete preset?"
        description="Agents that follow it fall back to Standard and keep their own changes."
        actionLabel="Delete"
        onAction={() => void remove()}
        cancelLabel="Cancel"
      />
    </>
  )
}
