'use client'

/** Connect a sandbox service by address and key, or change one. It is tried first, one step at a time. */
import { Banner } from '@astryxdesign/core/Banner'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { SandboxService, SandboxServiceList, SandboxServiceTest } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { isLoopback } from '@/sandboxes/services'
import { FormDialog } from '@/ui/shared/FormDialog'
import { StepChecklist, type ChecklistStep } from '@/ui/shared/StepChecklist'

/** How to give a service the helper that Agentry's chats need. */
export const NO_CHAT_HELPER = 'Chats cannot run in its sandboxes. On the service, remove AGENTRY_SANDBOX_DSH_RUNTIME_IMAGE=none and start it again.'

/** The test's answer as steps; `null` while it runs. */
export function testSteps(test: SandboxServiceTest | null): ChecklistStep[] {
  const isKey = test?.code === 'key-rejected' || test?.code === 'key-empty'
  const reached = test === null ? 'active' : test.ok || isKey ? 'done' : 'failed'
  const key = test === null || reached === 'failed' ? 'todo' : isKey ? 'failed' : 'done'
  return [
    { label: 'Reached', state: reached, ...(reached === 'failed' && test?.message ? { detail: test.message } : {}) },
    { label: 'Key accepted', state: key, ...(key === 'failed' && test?.message ? { detail: test.message } : {}) },
    { label: 'Chat helper ready', state: test === null || key !== 'done' ? 'todo' : test.chat_helper === 'missing' ? 'failed' : 'done', ...(test?.chat_helper === 'missing' ? { detail: NO_CHAT_HELPER } : test?.chat_helper === 'unknown' ? { detail: 'Not checked: the service is an older version.' } : {}) },
  ]
}

export function ServiceDialog({ service, here, onClose, onSaved }: {
  /** The one to change; `null` connects a new one. */
  service: SandboxService | null
  here: SandboxServiceList['here']
  onClose(): void
  onSaved(list: SandboxServiceList): void
}) {
  const [name, setName] = useState(service?.name ?? '')
  const [address, setAddress] = useState(service?.address ?? '')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** `undefined`: not tried since the address or key changed. */
  const [test, setTest] = useState<SandboxServiceTest | null | undefined>(undefined)

  const isMoved = service !== null && address.trim() !== (service.address ?? '')
  const needsTest = service === null || isMoved || key !== ''
  const isAccepted = test?.ok === true && test.chat_helper === 'missing'
  const edit = (set: (value: string) => void) => (value: string) => { set(value); setTest(undefined); setError(null) }

  const save = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (needsTest && !isAccepted) {
        setTest(null)
        const answer = await api.testSandboxService({ address: address.trim(), key })
        setTest(answer)
        // Without the helper it still works for sandboxes and terminals: the person decides.
        if (!answer.ok || answer.chat_helper === 'missing') return
      }
      onSaved(service === null
        ? await api.addSandboxService({ name: name.trim(), address: address.trim(), key })
        : await api.updateSandboxService(service.id, { name: name.trim(), ...(isMoved ? { address: address.trim() } : {}), ...(key === '' ? {} : { key }) }))
      onClose()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setTest(undefined)
      setError(err instanceof ApiError ? err.message : 'Could not connect the sandbox service.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title={service === null ? 'Connect a sandbox service' : service.name}
      isBusy={busy}
      action={{ label: isAccepted ? (service === null ? 'Connect anyway' : 'Save anyway') : service === null ? 'Connect' : 'Save', isLoading: busy, isDisabled: name.trim() === '' || address.trim() === '' || ((service === null || isMoved) && key === '') }}
      onSubmit={(event) => { event.preventDefault(); void save() }}
    >
      <VStack gap={4}>
        <TextInput label="Name" placeholder="Home Docker" value={name} onChange={setName} hasAutoFocus isDisabled={busy} />
        <TextInput label="Address" placeholder="https://sandbox.example.com" value={address} onChange={edit(setAddress)} isDisabled={busy} />
        <TextInput label="Key" type="password" value={key} onChange={edit(setKey)} isDisabled={busy} {...(service !== null && !isMoved ? { placeholder: 'Saved. Leave empty to keep it.' } : {})} />
        {here === 'server' && isLoopback(address) && <Banner status="warning" title="This address is the Agentry server itself, not your computer." />}
        {test !== undefined && <StepChecklist label="Connection" steps={testSteps(test)} />}
        {error !== null && <Banner status="error" title={error} />}
      </VStack>
    </FormDialog>
  )
}
