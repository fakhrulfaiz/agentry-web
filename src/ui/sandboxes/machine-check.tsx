'use client'

/**
 * The connect-and-save sequence shared by "Add a machine" and "Edit machine" when the connection changes:
 * test it, show the host key to confirm (SSH, first connection), save it, done. `machineChecklist` turns the
 * state into the steps of a `StepChecklist`.
 */
import { machineReason } from './format'
import { Text } from '@astryxdesign/core/Text'
import { useCallback, useRef, useState } from 'react'
import { ApiError, isSignedOut } from '@/api/client'
import type { MachineTest } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import type { ChecklistStep } from '@/ui/shared/StepChecklist'

export type CheckPhase = 'idle' | 'testing' | 'confirm' | 'saving' | 'ready' | 'failed'
export interface CheckState {
  phase: CheckPhase
  /** Where it stopped when `phase` is `failed`. */
  failedAt: 'test' | 'save' | null
  reason: string
  hostKey: string
}
const IDLE: CheckState = { phase: 'idle', failedAt: null, reason: '', hostKey: '' }

const wordsFor = (err: unknown, fallback: string) => (err instanceof ApiError && err.message ? err.message : fallback)

export function useMachineCheck({ test, save }: { test(): Promise<MachineTest>; save(hostKey: string | undefined): Promise<void> }) {
  const [state, setState] = useState<CheckState>(IDLE)
  // Always the latest callbacks, so a retry sees what the form holds now.
  const fns = useRef({ test, save })
  fns.current = { test, save }

  const doSave = useCallback(async (hostKey: string) => {
    setState({ phase: 'saving', failedAt: null, reason: '', hostKey })
    try {
      await fns.current.save(hostKey || undefined)
      setState({ phase: 'ready', failedAt: null, reason: '', hostKey })
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setState({ phase: 'failed', failedAt: 'save', reason: wordsFor(err, 'It could not be saved.'), hostKey })
    }
  }, [])

  const start = useCallback(async () => {
    setState({ phase: 'testing', failedAt: null, reason: '', hostKey: '' })
    try {
      const result = await fns.current.test()
      if (!result.ok) return setState({ phase: 'failed', failedAt: 'test', reason: machineReason(result.reason || 'It did not answer.'), hostKey: '' })
      if (result.host_key) return setState({ phase: 'confirm', failedAt: null, reason: '', hostKey: result.host_key })
      await doSave('')
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setState({ phase: 'failed', failedAt: 'test', reason: wordsFor(err, 'It could not be reached.'), hostKey: '' })
    }
  }, [doSave])

  return {
    state,
    start,
    confirm: () => void doSave(state.hostKey),
    retry: () => void (state.failedAt === 'save' ? doSave(state.hostKey) : start()),
    reset: () => setState(IDLE),
  }
}

/** The steps for the checklist; `host` is what it connects to ("studio-mini"), `name` the machine's name. */
export function machineChecklist(state: CheckState, host: string, name: string): ChecklistStep[] {
  const { phase, failedAt, reason, hostKey } = state
  const failedText = <Text type="supporting">{reason}</Text>
  const afterTest = phase === 'confirm' || phase === 'saving' || phase === 'ready' || failedAt === 'save'
  return [
    {
      label: `Connecting to ${host}`,
      state: failedAt === 'test' ? 'failed' : afterTest ? 'done' : phase === 'idle' ? 'todo' : 'active',
      detail: failedAt === 'test' ? failedText : undefined,
    },
    {
      label: 'Checking the machine',
      state: phase === 'confirm' ? 'active' : phase === 'saving' || phase === 'ready' || failedAt === 'save' ? 'done' : 'todo',
      detail: phase === 'confirm' ? (
        <>
          <Text type="supporting" color="secondary">This is the first time Agentry has connected to it. Its fingerprint is:</Text>
          <Text type="code">{hostKey}</Text>
          <Text type="supporting" color="secondary">Is this your machine?</Text>
        </>
      ) : undefined,
    },
    {
      label: 'Saving it and looking for GPUs',
      state: failedAt === 'save' ? 'failed' : phase === 'saving' ? 'active' : phase === 'ready' ? 'done' : 'todo',
      detail: failedAt === 'save' ? failedText : undefined,
    },
    {
      label: 'Ready',
      state: phase === 'ready' ? 'done' : 'todo',
      detail: phase === 'ready' ? <Text type="supporting" color="secondary">{`${name} is ready. New sandboxes can run on it.`}</Text> : undefined,
    },
  ]
}
