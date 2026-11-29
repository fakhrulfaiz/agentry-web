'use client'

/** Renames an environment (the list card menu and the detail page); an empty name clears it. */
import { TextInput } from '@astryxdesign/core/TextInput'
import { type FormEvent, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import { FormDialog } from '@/ui/shared/FormDialog'
import type { SandboxEnvironment } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'

const MAX_NAME = 80

export function RenameEnvironmentDialog({
  environment,
  onClose,
  onRenamed,
}: {
  environment: SandboxEnvironment | null
  onClose(): void
  onRenamed(updated: SandboxEnvironment): void
}) {
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!environment) return
    setName(environment.name ?? '')
    setError(null)
  }, [environment])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!environment || saving) return
    const next = name.trim()
    if (next.length > MAX_NAME) return setError(`Use at most ${String(MAX_NAME)} characters.`)
    setSaving(true)
    try {
      onRenamed(await api.renameSandboxEnvironment(environment.id, next))
      onClose()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not rename the sandbox.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog isOpen={environment !== null} onClose={onClose} width={440} title="Rename sandbox" onSubmit={(e) => void save(e)} action={{ label: 'Save', isLoading: saving }}>
      <TextInput
        label="Name"
        placeholder="Data analysis"
        description="Leave it empty to show the sandbox's id instead."
        value={name}
        onChange={(v) => { setName(v); setError(null) }}
        hasAutoFocus
        status={error ? { type: 'error', message: error } : undefined}
        statusVariant="detached"
      />
    </FormDialog>
  )
}
