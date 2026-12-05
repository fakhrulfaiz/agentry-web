'use client'

/**
 * "Add a machine" (admin): choose what kind of machine, give its details, then watch the checklist
 * connect to it, ask you to confirm its host key, save it and say it is ready. The private key lives
 * only in this dialog's state and in the test and save requests; it is cleared once the machine is saved or
 * the dialog closes.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { SelectableCard } from '@astryxdesign/core/SelectableCard'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { CloudIcon, CommandLineIcon, ServerStackIcon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { MachineInput, MachineKind } from '@/api/types'
import { FormDialog } from '@/ui/shared/FormDialog'
import { IconTile, type TileIcon } from '@/ui/shared/IconTile'
import { StepChecklist } from '@/ui/shared/StepChecklist'
import { machineChecklist, useMachineCheck } from './machine-check'

type AddKind = Exclude<MachineKind, 'docker'>
type Step = 'kind' | 'details' | 'check'

const KINDS: Array<{ kind: AddKind; title: string; blurb: string; icon: TileIcon; hue: 'teal' | 'orange' | 'blue' }> = [
  { kind: 'docker-ssh', title: 'Your own server', blurb: 'Runs Docker. Each sandbox is its own container, kept apart from the rest of the server. Recommended.', icon: ServerStackIcon, hue: 'teal' },
  { kind: 'ssh-machine', title: 'Your own machine, no containers', blurb: 'Agents work straight on the machine, as the user you sign in with.', icon: CommandLineIcon, hue: 'orange' },
  { kind: 'e2b', title: 'E2B, hosted', blurb: 'A hosted service that runs sandboxes for you. You need an E2B account.', icon: CloudIcon, hue: 'blue' },
]

/** `user@host` (a leading `ssh://` is fine) and a port become `ssh://user@host:port`; null when it is not an address. */
export function sshUrl(address: string, port: number): { url: string; host: string } | null {
  const bare = address.trim().replace(/^ssh:\/\//, '').replace(/\/+$/, '')
  const at = bare.indexOf('@')
  const user = bare.slice(0, at)
  const host = bare.slice(at + 1)
  if (at < 1 || !host || /[\s/@]/.test(user + host)) return null
  return { url: `ssh://${user}@${host}:${port}`, host }
}

export function AddMachineDialog({ isOpen, onClose, onAdded }: { isOpen: boolean; onClose(): void; onAdded(): void }) {
  const [step, setStep] = useState<Step>('kind')
  const [kind, setKind] = useState<AddKind>('docker-ssh')
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [port, setPort] = useState(22)
  const [privateKey, setPrivateKey] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [template, setTemplate] = useState('')

  const isSsh = kind !== 'e2b'
  const target = isSsh ? sshUrl(address, port) : null
  const host = isSsh ? (target?.host ?? '') : 'E2B'
  const machineName = name.trim() || host

  const body = (hostKey?: string): MachineInput => ({
    name: machineName,
    kind,
    config: isSsh ? { url: target?.url } : { ...(template.trim() ? { template: template.trim() } : {}) },
    secrets: isSsh ? { private_key: privateKey } : { api_key: apiKey.trim() },
    ...(hostKey ? { host_key: hostKey } : {}),
  })
  const check = useMachineCheck({
    test: () => api.testMachine(body()),
    save: async (hostKey) => {
      await api.createMachine(body(hostKey))
      // The key has done its job.
      setPrivateKey('')
      setApiKey('')
      onAdded()
    },
  })

  useEffect(() => {
    if (isOpen) return
    setStep('kind'); setKind('docker-ssh'); setName(''); setAddress(''); setPort(22); setPrivateKey(''); setApiKey(''); setTemplate('')
    check.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const chosen = KINDS.find((k) => k.kind === kind)!
  const detailsReady = isSsh ? target !== null && privateKey.trim() !== '' : apiKey.trim() !== ''
  const phase = check.state.phase
  const busy = phase === 'testing' || phase === 'saving'

  function run() {
    setStep('check')
    void check.start()
  }

  let title = 'Add a machine'
  let subtitle = 'Choose where sandboxes can run.'
  if (step !== 'kind') {
    title = kind === 'docker-ssh' ? 'Add your own server' : kind === 'ssh-machine' ? 'Add your own machine' : 'Add an E2B account'
    subtitle = kind === 'docker-ssh'
      ? 'Agentry signs in over SSH and runs each sandbox as a Docker container on it. Give it a user that can run Docker.'
      : kind === 'ssh-machine'
        ? 'Agentry signs in over SSH and lets agents work on the machine directly.'
        : 'Sandboxes run on E2B with your account. Agentry only needs an API key.'
  }

  let action: { label: string; onClick?(): void; isDisabled?: boolean; isLoading?: boolean } = { label: 'Continue', onClick: () => setStep('details') }
  let cancel: { label: string; onClick(): void } | undefined
  if (step === 'details') {
    action = { label: 'Connect', onClick: run, isDisabled: !detailsReady }
    cancel = { label: 'Back', onClick: () => setStep('kind') }
  }
  if (step === 'check') {
    cancel = { label: 'Back', onClick: () => { check.reset(); setStep('details') } }
    if (phase === 'confirm') action = { label: 'Yes, it is my machine', onClick: check.confirm }
    else if (phase === 'failed') action = { label: 'Try again', onClick: check.retry }
    else if (phase === 'ready') {
      action = { label: 'Done', onClick: onClose }
      cancel = { label: 'Add another', onClick: () => { check.reset(); setStep('kind'); setName(''); setAddress(''); setPrivateKey(''); setApiKey('') } }
    } else action = { label: 'Connecting', isLoading: true, isDisabled: true }
  }

  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      width={560}
      label="Add a machine"
      isBusy={busy}
      action={action}
      cancel={cancel}
    >
      {step === 'kind' && (
        <VStack gap={2} role="radiogroup" aria-label="Kind of machine">
          {KINDS.map((k) => (
            <SelectableCard key={k.kind} label={k.title} isSelected={kind === k.kind} onChange={(on) => on && setKind(k.kind)} padding={3}>
              <HStack gap={3} vAlign="start">
                <IconTile icon={k.icon} hue={k.hue} size="sm" />
                <VStack gap={0.5}>
                  <Text weight="medium">{k.title}</Text>
                  <Text type="supporting" color="secondary">{k.blurb}</Text>
                </VStack>
              </HStack>
            </SelectableCard>
          ))}
        </VStack>
      )}
      {step === 'details' && (
        <>
          {kind === 'ssh-machine' && (
            <Banner status="warning" title="Nothing keeps agents apart from the machine." description="They run as the user you sign in with, with that user's sudo rights and every file it can reach. Use a machine you could rebuild, and a user made for this." />
          )}
          <TextInput label="Name" isOptional placeholder={isSsh ? 'studio-mini' : 'E2B'} description="Shown in the list and when you pick where a sandbox runs." value={name} onChange={setName} />
          {isSsh ? (
            <>
              <HStack gap={3} vAlign="start">
                <StackItem size="fill">
                  <TextInput label="Address" placeholder="deploy@studio-mini.local" description="The user and the machine, like user@host." value={address} onChange={setAddress} isRequired />
                </StackItem>
                <NumberInput label="Port" min={1} max={65535} value={port} onChange={setPort} />
              </HStack>
              <TextArea label="Private key" rows={5} hasSpellCheck={false} placeholder={'-----BEGIN OPENSSH PRIVATE KEY-----'} description="The key for that user; its public half must already be allowed on the machine. Kept encrypted by the sandbox service and never shown again." value={privateKey} onChange={setPrivateKey} isRequired />
            </>
          ) : (
            <>
              <TextInput label="API key" type="password" value={apiKey} onChange={setApiKey} isRequired description="Kept encrypted by the sandbox service and never shown again." />
              <TextInput label="Template" isOptional placeholder="base" description="The E2B template to start from. Leave empty for the default." value={template} onChange={setTemplate} />
            </>
          )}
        </>
      )}
      {step === 'check' && (
        <VStack gap={3}>
          <Text type="supporting" color="secondary">{`Adding ${machineName || chosen.title.toLowerCase()}.`}</Text>
          <StepChecklist label="Adding the machine" steps={machineChecklist(check.state, host, machineName)} />
        </VStack>
      )}
    </FormDialog>
  )
}
