'use client'

/**
 * Connecting a sandbox service in the desktop app: have the app run one in this computer's Docker, or connect one that
 * runs already. The app's shell does the work (`desktop/sandbox-setup.mjs`); this follows its steps.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { SelectableCard } from '@astryxdesign/core/SelectableCard'
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useRef, useState } from 'react'
import { desktopCall } from '@/ui/shared/choose-folder'
import { FormDialog } from '@/ui/shared/FormDialog'
import { StepChecklist, type ChecklistStep } from '@/ui/shared/StepChecklist'

export interface SetupState {
  docker: 'found' | 'missing'
  /** Of the service in this computer's Docker, running or stopped. */
  address?: string
  progress?: { step: 'docker' | 'download' | 'start' | 'connect' | 'done'; error?: string }
}

export const askSetup = <T,>(action: 'state' | 'start' | 'stop') => desktopCall<T>('sandbox-setup', { action })

const STEPS = [['docker', 'Docker is running'], ['download', 'Downloading'], ['start', 'Starting'], ['connect', 'Connected']] as const

export function setupSteps(progress: NonNullable<SetupState['progress']>): ChecklistStep[] {
  const at = progress.step === 'done' ? STEPS.length : STEPS.findIndex(([step]) => step === progress.step)
  return STEPS.map(([, label], i) => ({ label, state: i < at ? 'done' : i > at ? 'todo' : progress.error === undefined ? 'active' : 'failed', ...(i === at && progress.error !== undefined ? { detail: progress.error } : {}) }))
}

const POLL_MS = 1000

export function SetUpServiceDialog({ start = false, onClose, onManual, onDone }: {
  /** Goes straight to work: the service was set up before and is stopped. */
  start?: boolean
  onClose(): void
  /** The person has an address and a key. */
  onManual(): void
  onDone(): void
}) {
  const [choice, setChoice] = useState<'here' | 'other'>('here')
  const [state, setState] = useState<SetupState | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const begin = async () => {
    setIsRunning(true)
    setState((current) => ({ docker: current?.docker ?? 'found', progress: { step: 'docker' } }))
    await askSetup('start')
  }
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (start) void begin()
    else void askSetup<SetupState>('state').then((answer) => {
      if (answer?.docker === undefined) return
      const step = answer.progress?.step
      // The dialog was closed while it worked: follow it again.
      if (step !== undefined && step !== 'done' && answer.progress?.error === undefined) { setState(answer); setIsRunning(true) } else setState({ ...answer, progress: undefined })
    })
  }, [start])
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    if (!isRunning) return
    const timer = setInterval(() => {
      void askSetup<SetupState>('state').then((answer) => {
        if (answer?.progress === undefined) return
        setState(answer)
        if (answer.progress.error !== undefined) setIsRunning(false)
        if (answer.progress.step === 'done') { setIsRunning(false); done.current() }
      })
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [isRunning])

  const noDocker = state?.docker === 'missing'
  const progress = state?.progress
  const isDone = progress?.step === 'done'
  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title="Connect a sandbox service"
      action={{ label: isDone ? 'Done' : choice === 'other' ? 'Continue' : progress?.error !== undefined ? 'Try again' : 'Set up', isLoading: isRunning, isDisabled: choice === 'here' && noDocker }}
      cancel={{ label: isRunning ? 'Hide' : 'Cancel', onClick: onClose }}
      hideCancel={isDone}
      onSubmit={(event) => { event.preventDefault(); if (isDone) onClose(); else if (choice === 'other') onManual(); else if (!isRunning) void begin() }}
    >
      <VStack gap={4}>
        {progress === undefined && (
          <VStack gap={2} role="radiogroup" aria-label="Sandbox service">
            <SelectableCard label="Set up on this computer" isSelected={choice === 'here'} onChange={(on) => on && setChoice('here')} padding={3}>
              <Text weight="medium">Set up on this computer</Text>
            </SelectableCard>
            <SelectableCard label="Connect one that is running" isSelected={choice === 'other'} onChange={(on) => on && setChoice('other')} padding={3}>
              <Text weight="medium">Connect one that is running</Text>
            </SelectableCard>
          </VStack>
        )}
        {choice === 'here' && noDocker && (
          <Banner status="warning" title="Docker was not found on this computer." description={<Link href="https://docs.docker.com/get-started/get-docker/" target="_blank" rel="noreferrer">Get Docker</Link>} />
        )}
        {choice === 'here' && state !== null && !noDocker && progress === undefined && <Banner status="warning" title="The service gets full control of Docker on this computer. Only this computer can reach it." />}
        {progress !== undefined && <StepChecklist label="Set up" steps={setupSteps(progress)} />}
      </VStack>
    </FormDialog>
  )
}
