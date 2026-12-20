'use client'

/** "Computer for this chat": use the bot's, a sandbox you choose, or this server, for this one chat. */
import { CHOOSE_FOLDER, chooseFolder, chooseFolderEntry, chooseFolderOffered } from '@/ui/shared/choose-folder'
import { Banner } from '@astryxdesign/core/Banner'
import { Selector } from '@astryxdesign/core/Selector'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Room, SandboxEnvironment } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { canChatIn, environmentName } from '@/ui/sandboxes/format'
import { FormDialog } from '@/ui/shared/FormDialog'
import { announceBotRosterChanged } from './bot-roster-events'
import { SHARED_WARNING, computerChoices } from './computer'
import { useComputerPlaces } from './use-computer-places'

type Choice = 'bot' | 'shared' | 'sandbox' | 'server'

/** The dialog's choice for a chat's saved override. */
const choiceOf = (current: Room['computer']): Choice => current == null ? 'bot' : current.kind


export function RoomComputerDialog({ room, isOpen, onClose, onSaved, onError }: {
  room: Room
  isOpen: boolean
  onClose(): void
  onSaved(): void
  onError(message: string): void
}) {
  const current = room.computer ?? null
  const [choice, setChoice] = useState<Choice>(choiceOf(current))
  const [environmentId, setEnvironmentId] = useState(current?.environment_id ?? '')
  const [sandboxes, setSandboxes] = useState<SandboxEnvironment[] | null>(null)
  const [saving, setSaving] = useState(false)
  const places = useComputerPlaces()

  useEffect(() => {
    if (!isOpen) return
    setChoice(choiceOf(current))
    setEnvironmentId(current?.environment_id ?? '')
    let alive = true
    Promise.resolve()
      .then(() => api.listSandboxEnvironments())
      .then((list) => { if (alive) setSandboxes(list.data.filter((env) => (env.provider === 'sandbox' || env.provider === 'host') && canChatIn(env))) }, () => { if (alive) setSandboxes(null) })
    return () => { alive = false }
    // Re-read only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const save = async () => {
    if (choice === 'sandbox' && environmentId === '') return onError('Pick a sandbox for this chat.')
    setSaving(true)
    try {
      await api.setRoomComputer(room.id, choice === 'bot' ? null : choice === 'sandbox' ? { kind: 'sandbox', environment_id: environmentId } : { kind: choice })
      announceBotRosterChanged()
      onSaved()
      onClose()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      onError(err instanceof ApiError ? err.message : 'Could not change this chat’s computer.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Computer for this chat"
      isBusy={saving}
      action={{ label: 'Save', isLoading: saving, onClick: () => void save() }}
      onSubmit={(event) => { event.preventDefault(); void save() }}
    >
      <Selector
        label="Computer for this chat"
        value={choice}
        onChange={(value) => setChoice(value === 'shared' || value === 'sandbox' || value === 'server' ? value : 'bot')}
        options={[
          { value: 'bot', label: 'Use the bot’s computer' },
          ...computerChoices(places).filter((c) => (c.kind === 'shared' || c.kind === 'sandbox' || c.kind === 'server') && !c.needsSandbox).map((c) => ({ value: c.kind, label: c.title })),
        ]}
      />
      {choice === 'shared' && <Banner status="warning" title={SHARED_WARNING} />}
      {choice === 'sandbox' && (
        <Selector
          label="Sandbox"
          placeholder="Pick a sandbox"
          value={environmentId === '' ? undefined : environmentId}
          onChange={(value) => {
            if (value !== CHOOSE_FOLDER) return setEnvironmentId(value ?? '')
            void chooseFolder().then((chosen) => {
              if ('environment' in chosen) {
                setSandboxes((list) => [...(list ?? []).filter((env) => env.id !== chosen.environment.id), chosen.environment])
                setEnvironmentId(chosen.environment.id)
              } else if ('error' in chosen) onError(chosen.error)
            })
          }}
          options={[
            ...(sandboxes ?? []).map((env) => ({ value: env.id, label: environmentName(env) })),
            ...(chooseFolderOffered(sandboxes) ? [{ value: CHOOSE_FOLDER, label: chooseFolderEntry.name }] : []),
            ...(environmentId !== '' && sandboxes !== null && !sandboxes.some((env) => env.id === environmentId)
              ? [{ value: environmentId, label: 'Removed sandbox' }]
              : []),
          ]}
        />
      )}
    </FormDialog>
  )
}
