'use client'

/**
 * "Edit machine" (admin): rename it, limit how many sandboxes run at once, turn it on or off. Changing
 * its address or key runs the same connection check as adding (and asks for the host key again) before saving.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { StackItem } from '@astryxdesign/core/Layout'
import { Switch } from '@astryxdesign/core/Switch'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Machine, MachineUpdate } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'
import { StepChecklist } from '@/ui/shared/StepChecklist'
import { sshUrl } from './AddMachineDialog'
import { machineChecklist, useMachineCheck } from './machine-check'

const addressOf = (machine: Machine) => (machine.config.url ?? '').replace(/^ssh:\/\//, '').replace(/:\d+$/, '')
const portOf = (machine: Machine) => Number(/:(\d+)$/.exec(machine.config.url ?? '')?.[1] ?? 22)

export function EditMachineDialog({ machine, onClose, onSaved }: { machine: Machine | null; onClose(): void; onSaved(): void }) {
  const [name, setName] = useState('')
  const [maxRunning, setMaxRunning] = useState<number | null>(null)
  const [enabled, setEnabled] = useState(true)
  const [changing, setChanging] = useState(false)
  const [address, setAddress] = useState('')
  const [port, setPort] = useState(22)
  const [secret, setSecret] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [checking, setChecking] = useState(false)

  const isSsh = machine?.kind === 'docker-ssh' || machine?.kind === 'ssh-machine'
  const target = isSsh ? sshUrl(address, port) : null
  const basics = (): MachineUpdate => ({ name: name.trim() || machine?.name, max_running: maxRunning, enabled })
  const connection = (hostKey?: string): MachineUpdate => ({
    ...(isSsh ? { config: { ...machine?.config, url: target?.url }, secrets: { private_key: secret } } : { secrets: { api_key: secret.trim() } }),
    ...(hostKey ? { host_key: hostKey } : {}),
  })

  const check = useMachineCheck({
    test: () => api.testMachine({
      name: name.trim() || machine!.name,
      kind: machine!.kind as 'docker-ssh' | 'ssh-machine' | 'e2b',
      config: isSsh ? { url: target?.url } : { ...machine!.config },
      secrets: isSsh ? { private_key: secret } : { api_key: secret.trim() },
    }),
    save: async (hostKey) => {
      await api.updateMachine(machine!.id, { ...basics(), ...connection(hostKey) })
      setSecret('')
      onSaved()
    },
  })

  useEffect(() => {
    if (!machine) return
    setName(machine.name)
    setMaxRunning(machine.max_running ?? null)
    setEnabled(machine.enabled)
    setChanging(false)
    setAddress(addressOf(machine))
    setPort(portOf(machine))
    setSecret('')
    setError(null)
    setChecking(false)
    check.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [machine])

  if (!machine) return <FormDialog isOpen={false} onClose={onClose} title="Edit machine" action={{ label: 'Save' }}><span /></FormDialog>

  const phase = check.state.phase
  const busy = saving || phase === 'testing' || phase === 'saving'
  const connectionReady = !changing || (secret.trim() !== '' && (!isSsh || target !== null))

  async function saveBasics() {
    setSaving(true)
    setError(null)
    try {
      await api.updateMachine(machine!.id, basics())
      onSaved()
      onClose()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save the changes.')
    } finally {
      setSaving(false)
    }
  }

  function save() {
    if (!changing) return void saveBasics()
    setChecking(true)
    void check.start()
  }

  let action: { label: string; onClick?(): void; isDisabled?: boolean; isLoading?: boolean } = { label: 'Save', onClick: save, isDisabled: !connectionReady || name.trim() === '', isLoading: saving }
  let cancel: { label: string; onClick(): void } | undefined
  if (checking) {
    cancel = { label: 'Back', onClick: () => { check.reset(); setChecking(false) } }
    if (phase === 'confirm') action = { label: 'Yes, it is my machine', onClick: check.confirm }
    else if (phase === 'failed') action = { label: 'Try again', onClick: check.retry }
    else if (phase === 'ready') { action = { label: 'Done', onClick: onClose }; cancel = undefined }
    else action = { label: 'Connecting', isLoading: true, isDisabled: true }
  }

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title={checking ? 'Check the new connection' : `Edit ${machine.name}`}
      subtitle={checking ? undefined : 'Changes apply to new sandboxes. Ones already running keep going.'}
      width={560}
      label="Edit machine"
      isBusy={busy}
      action={action}
      cancel={cancel}
    >
      {checking ? (
        <StepChecklist label="Checking the machine" steps={machineChecklist(check.state, isSsh ? (target?.host ?? '') : 'E2B', name.trim() || machine.name)} />
      ) : (
        <>
          {error !== null && <Banner status="error" title={error} />}
          <TextInput label="Name" value={name} onChange={setName} isRequired />
          <NumberInput label="Most sandboxes at once" isOptional min={1} step={1} description="Leave empty for no limit on this machine." value={maxRunning} onChange={setMaxRunning} />
          <Switch label="On" description="When off, new sandboxes cannot start here. Ones already there are not touched." value={enabled} onChange={setEnabled} />
          {machine.kind !== 'docker' && (
            changing ? (
              <VStack gap={3}>
                {isSsh && (
                  <HStack gap={3} vAlign="start">
                    <StackItem size="fill"><TextInput label="Address" description="The user and the machine, like user@host." value={address} onChange={setAddress} isRequired /></StackItem>
                    <NumberInput label="Port" min={1} max={65535} value={port} onChange={setPort} />
                  </HStack>
                )}
                {isSsh ? (
                  <TextArea label="Private key" rows={5} hasSpellCheck={false} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" description="The saved key is never shown, so enter it again to change the address. It is checked before anything is saved." value={secret} onChange={setSecret} isRequired />
                ) : (
                  <TextInput label="API key" type="password" description="The new key is checked before anything is saved." value={secret} onChange={setSecret} isRequired />
                )}
                <HStack><Button label="Keep the current connection" variant="ghost" size="sm" onClick={() => { setChanging(false); setSecret('') }} /></HStack>
              </VStack>
            ) : (
              <HStack><Button label="Change address or key" variant="secondary" size="sm" onClick={() => setChanging(true)} /></HStack>
            )
          )}
        </>
      )}
    </FormDialog>
  )
}
