'use client'

/** One sandbox from the office's server room: its state, start or stop, and a snapshot. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import Link from 'next/link'
import { useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { SandboxEnvironment } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { useFocusFirstControl } from '@/ui/chat/focus'
import { environmentLook, environmentName } from '@/ui/sandboxes/format'
import { OfficePanel } from './OfficePanel'

export function SandboxPanel({ environment, onChanged, onClose }: {
  environment: SandboxEnvironment
  onChanged(updated: SandboxEnvironment): void
  onClose(): void
}) {
  const actions = useFocusFirstControl<HTMLDivElement>()
  const [busy, setBusy] = useState<'start' | 'stop' | 'snapshot' | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const name = environmentName(environment)
  const state = environment.sandbox?.state

  const run = async (action: 'start' | 'stop' | 'snapshot') => {
    if (busy) return
    setBusy(action)
    setError(null)
    setNote(null)
    try {
      if (action === 'snapshot') {
        await api.saveEnvironmentSnapshot(environment.id)
        setNote('Saving a snapshot. It appears on the sandbox page when ready.')
      } else {
        onChanged(action === 'start' ? await api.startSandboxEnvironment(environment.id) : await api.stopSandboxEnvironment(environment.id))
      }
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : `Could not do that to ${name}.`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <OfficePanel
      label={`Sandbox ${name}`}
      title={name}
      extra={<Link href={`/sandboxes/${encodeURIComponent(environment.id)}`}>Open page</Link>}
      onClose={onClose}
    >
      <Text color="secondary">{environmentLook(environment).text}</Text>
      <div ref={actions}>
        <HStack gap={2} wrap="wrap">
          {state === 'stopped' && <Button label="Start" variant="primary" isLoading={busy === 'start'} onClick={() => void run('start')} />}
          {state === 'running' && <Button label="Stop" variant="secondary" isLoading={busy === 'stop'} onClick={() => void run('stop')} />}
          {(state === 'running' || state === 'stopped') && (
            <Button label="Save snapshot" variant="secondary" isLoading={busy === 'snapshot'} onClick={() => void run('snapshot')} />
          )}
        </HStack>
      </div>
      {note && <Text type="supporting">{note}</Text>}
      {error && <Banner status="error" title={error} />}
    </OfficePanel>
  )
}
