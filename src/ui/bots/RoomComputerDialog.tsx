'use client'

/** "Computer for this chat": use the bot's, a sandbox you choose, or this server, for this one chat. */
import { Selector } from '@astryxdesign/core/Selector'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Room, SandboxEnvironment } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { canChatIn, environmentName } from '@/ui/sandboxes/format'
import { FormDialog } from '@/ui/shared/FormDialog'
import { announceBotRosterChanged } from './bot-roster-events'

type Choice = 'bot' | 'sandbox' | 'server'

export function RoomComputerDialog({ room, isOpen, onClose, onSaved, onError }: {
  room: Room
  isOpen: boolean
  onClose(): void
  onSaved(): void
  onError(message: string): void
}) {
  const current = room.computer ?? null
  const [choice, setChoice] = useState<Choice>(current === null ? 'bot' : current.kind === 'sandbox' ? 'sandbox' : 'server')
  const [environmentId, setEnvironmentId] = useState(current?.environment_id ?? '')
  const [sandboxes, setSandboxes] = useState<SandboxEnvironment[] | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setChoice(current === null ? 'bot' : current.kind === 'sandbox' ? 'sandbox' : 'server')
    setEnvironmentId(current?.environment_id ?? '')
    let alive = true
    Promise.resolve()
      .then(() => api.listSandboxEnvironments())
      .then((list) => { if (alive) setSandboxes(list.data.filter((env) => env.provider === 'sandbox' && canChatIn(env))) }, () => { if (alive) setSandboxes(null) })
    return () => { alive = false }
    // Re-read only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const save = async () => {
    if (choice === 'sandbox' && environmentId === '') return onError('Pick a sandbox for this chat.')
    setSaving(true)
    try {
      await api.setRoomComputer(room.id, choice === 'bot' ? null : choice === 'server' ? { kind: 'server' } : { kind: 'sandbox', environment_id: environmentId })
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
      note="Applies from the next message."
      isBusy={saving}
      action={{ label: 'Save', isLoading: saving, onClick: () => void save() }}
      onSubmit={(event) => { event.preventDefault(); void save() }}
    >
      <Selector
        label="Computer for this chat"
        value={choice}
        onChange={(value) => setChoice(value === 'sandbox' || value === 'server' ? value : 'bot')}
        options={[
          { value: 'bot', label: 'Use the bot’s computer' },
          { value: 'sandbox', label: 'A sandbox you choose' },
          { value: 'server', label: 'This server, no sandbox' },
        ]}
      />
      {choice === 'sandbox' && (
        <Selector
          label="Sandbox"
          placeholder="Pick a sandbox"
          value={environmentId === '' ? undefined : environmentId}
          onChange={(value) => setEnvironmentId(value ?? '')}
          options={[
            ...(sandboxes ?? []).map((env) => ({ value: env.id, label: environmentName(env) })),
            ...(environmentId !== '' && sandboxes !== null && !sandboxes.some((env) => env.id === environmentId)
              ? [{ value: environmentId, label: 'Removed sandbox' }]
              : []),
          ]}
        />
      )}
    </FormDialog>
  )
}
