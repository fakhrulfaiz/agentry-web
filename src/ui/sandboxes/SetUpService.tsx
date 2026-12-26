'use client'

/**
 * Connecting a sandbox service in the desktop app: have the app run one in this computer's Docker, or connect one that
 * runs already, or use E2B or Daytona with a key. The app's shell does the work (`desktop/sandbox-setup.mjs`,
 * `desktop/hosted-sandboxes.mjs`); this follows its steps.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { SelectableCard } from '@astryxdesign/core/SelectableCard'
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useRef, useState } from 'react'
import { desktopCall } from '@/ui/shared/choose-folder'
import { FormDialog } from '@/ui/shared/FormDialog'
import { StepChecklist, type ChecklistStep } from '@/ui/shared/StepChecklist'

export interface SetupState {
  docker: 'found' | 'missing'
  /** Of the service in this computer's Docker, running or stopped. */
  address?: string
  /** This app can connect E2B and Daytona by itself. */
  hosted?: boolean
  progress?: { step: 'docker' | 'download' | 'start' | 'connect' | 'done'; error?: string }
}

export const askSetup = <T,>(action: 'state' | 'start' | 'stop') => desktopCall<T>('sandbox-setup', { action })

const STEPS = [['docker', 'Docker is running'], ['download', 'Downloading'], ['start', 'Starting'], ['connect', 'Connected']] as const

export function setupSteps(progress: NonNullable<SetupState['progress']>): ChecklistStep[] {
  const at = progress.step === 'done' ? STEPS.length : STEPS.findIndex(([step]) => step === progress.step)
  return STEPS.map(([, label], i) => ({ label, state: i < at ? 'done' : i > at ? 'todo' : progress.error === undefined ? 'active' : 'failed', ...(i === at && progress.error !== undefined ? { detail: progress.error } : {}) }))
}

const HOSTED = { e2b: { name: 'E2B', keys: 'https://console.e2b.dev/?tab=keys' }, daytona: { name: 'Daytona', keys: 'https://app.daytona.io/dashboard/keys' } } as const

const POLL_MS = 1000

export function SetUpServiceDialog({ start = false, onClose, onManual, onDone }: {
  /** Goes straight to work: the service was set up before and is stopped. */
  start?: boolean
  onClose(): void
  /** The person has an address and a key. */
  onManual(): void
  onDone(): void
}) {
  const [choice, setChoice] = useState<'here' | 'hosted' | 'server' | 'other'>('here')
  const [servers, setServers] = useState<{ id: string; name: string }[]>([])
  const [server, setServer] = useState('')
  useEffect(() => {
    if (!start) void desktopCall<{ id: string; name: string }[]>('server-sandboxes').then((list) => { if (Array.isArray(list)) { setServers(list); setServer(list[0]?.id ?? '') } }, () => undefined)
  }, [start])
  const [kind, setKind] = useState<keyof typeof HOSTED>('e2b')
  const [key, setKey] = useState('')
  const [refused, setRefused] = useState<string | null>(null)
  const [state, setState] = useState<SetupState | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [isConnecting, setIsConnecting] = useState(false)
  const connect = async () => {
    setIsConnecting(true)
    setRefused(null)
    const answer = await (choice === 'server' ? desktopCall<{ ok?: boolean; error?: string }>('server-sandboxes', server) : desktopCall<{ ok?: boolean; error?: string }>('sandbox-setup', { action: 'hosted', kind, key })).catch(() => undefined)
    setIsConnecting(false)
    if (answer?.ok !== true) return setRefused(answer?.error ?? 'It could not be connected.')
    onDone()
    onClose()
  }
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
      action={{ label: isDone ? 'Done' : choice === 'other' ? 'Continue' : choice === 'hosted' || choice === 'server' ? 'Connect' : progress?.error !== undefined ? 'Try again' : 'Set up', isLoading: isRunning || isConnecting, isDisabled: (choice === 'here' && noDocker) || (choice === 'hosted' && key.trim() === '') }}
      cancel={{ label: isRunning ? 'Hide' : 'Cancel', onClick: onClose }}
      hideCancel={isDone}
      onSubmit={(event) => { event.preventDefault(); if (isDone) onClose(); else if (choice === 'other') onManual(); else if (choice === 'server') { if (!isConnecting && server !== '') void connect() } else if (choice === 'hosted') { if (!isConnecting && key.trim() !== '') void connect() } else if (!isRunning) void begin() }}
    >
      <VStack gap={4}>
        {progress === undefined && (
          <VStack gap={2} role="radiogroup" aria-label="Sandbox service">
            <SelectableCard label="Set up on this computer" isSelected={choice === 'here'} onChange={(on) => on && setChoice('here')} padding={3}>
              <Text weight="medium">Set up on this computer</Text>
            </SelectableCard>
            {servers.length > 0 && (
              <SelectableCard label="Use my server's" isSelected={choice === 'server'} onChange={(on) => { if (on) { setChoice('server'); setRefused(null) } }} padding={3}>
                <Text weight="medium">Use my server&apos;s</Text>
              </SelectableCard>
            )}
            {state?.hosted === true && (
              <SelectableCard label="Use E2B or Daytona" isSelected={choice === 'hosted'} onChange={(on) => on && setChoice('hosted')} padding={3}>
                <Text weight="medium">Use E2B or Daytona</Text>
              </SelectableCard>
            )}
            <SelectableCard label="Connect one that is running" isSelected={choice === 'other'} onChange={(on) => on && setChoice('other')} padding={3}>
              <Text weight="medium">Connect one that is running</Text>
            </SelectableCard>
          </VStack>
        )}
        {choice === 'server' && progress === undefined && (
          <VStack gap={3}>
            {servers.length > 1 && <Selector label="Server" value={server} onChange={(value) => { setServer(value ?? ''); setRefused(null) }} options={servers.map(({ id, name }) => ({ value: id, label: name }))} />}
            {refused !== null && <Banner status="error" title={refused} />}
          </VStack>
        )}
        {choice === 'hosted' && progress === undefined && (
          <VStack gap={3}>
            <SegmentedControl label="Where" value={kind} onChange={(value) => { setKind(value as keyof typeof HOSTED); setRefused(null) }}>
              {Object.entries(HOSTED).map(([id, { name }]) => <SegmentedControlItem key={id} value={id} label={name} />)}
            </SegmentedControl>
            <TextInput label={`${HOSTED[kind].name} API key`} type="password" value={key} onChange={(value) => { setKey(value); setRefused(null) }} />
            <Link href={HOSTED[kind].keys} target="_blank" rel="noreferrer">Get a key</Link>
            <Banner status="warning" title={`Files of a sandbox there are kept by ${HOSTED[kind].name}, which may charge you.`} />
            {refused !== null && <Banner status="error" title={refused} />}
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
