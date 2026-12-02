'use client'

/** Create, rename and delete dialogs for bot departments (folders that group bots). */
import { Banner } from '@astryxdesign/core/Banner'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { BotDepartment } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'

function useAction(onDone: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (task: () => Promise<unknown>, fallback: string) => {
    setBusy(true)
    setError(null)
    try {
      await task()
      onDone()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : fallback)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}

/** One dialog for a new department or a rename; `department` null means new. */
export function DepartmentNameDialog({ isOpen, department, onClose, onDone }: {
  isOpen: boolean
  department: BotDepartment | null
  onClose(): void
  onDone(): void
}) {
  const [name, setName] = useState('')
  const { busy, error, setError, run } = useAction(() => { onDone(); onClose() })
  useEffect(() => { if (isOpen) { setName(department?.name ?? ''); setError(null) } }, [isOpen, department, setError])
  const submit = () => void run(
    () => department === null ? api.createBotDepartment(name.trim()) : api.renameBotDepartment(department.id, name.trim()),
    'Could not save the department.',
  )
  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      title={department === null ? 'New department' : 'Rename department'}
      subtitle="A folder for your bots. It never limits who a bot can ask."
      isBusy={busy}
      onSubmit={(e) => { e.preventDefault(); submit() }}
      action={{ label: department === null ? 'Create' : 'Save', isLoading: busy, isDisabled: name.trim() === '' }}
    >
      {error !== null && <Banner status="error" title={error} />}
      <TextInput label="Name" value={name} onChange={setName} isRequired />
    </FormDialog>
  )
}

export function DeleteDepartmentDialog({ department, botCount, onClose, onDone }: {
  department: BotDepartment | null
  botCount: number
  onClose(): void
  onDone(): void
}) {
  const { busy, error, run } = useAction(() => { onDone(); onClose() })
  return (
    <FormDialog
      isOpen={department !== null}
      onClose={onClose}
      title={`Delete ${department?.name ?? 'department'}?`}
      isBusy={busy}
      action={{
        label: 'Delete department',
        variant: 'destructive',
        isLoading: busy,
        onClick: () => { if (department !== null) void run(() => api.deleteBotDepartment(department.id), 'Could not delete the department.') },
      }}
    >
      {error !== null && <Banner status="error" title={error} />}
      <Text>{botCount === 0 ? 'No bots are in this department.' : `${botCount} ${botCount === 1 ? 'bot' : 'bots'} will move to Bots. No bot or chat is deleted.`}</Text>
    </FormDialog>
  )
}
