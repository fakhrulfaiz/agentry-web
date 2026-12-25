'use client'

/**
 * Confirms deleting an environment (list card menu and detail page). When it
 * has snapshots they are kept unless "Also delete its N snapshots" is ticked.
 */
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Text } from '@astryxdesign/core/Text'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { FormDialog } from '@/ui/shared/FormDialog'

export function DeleteEnvironmentDialog({ environmentId, name, isElsewhere = false, isOpen, onClose, onConfirm }: {
  environmentId: string
  name: string
  /** Made by another Agentry or on the service's page: it stays there, this Agentry forgets it. */
  isElsewhere?: boolean
  isOpen: boolean
  onClose(): void
  onConfirm(deleteSnapshots: boolean): void
}) {
  const [count, setCount] = useState(0)
  const [also, setAlso] = useState(false)
  useEffect(() => {
    if (!isOpen) return
    setAlso(false)
    setCount(0)
    let live = true
    void (async () => {
      try {
        const page = await api.listEnvironmentSnapshots(environmentId)
        if (live) setCount(page.data.length)
      } catch {
        // Without the count the checkbox stays hidden and snapshots are kept.
      }
    })()
    return () => { live = false }
  }, [isOpen, environmentId])
  return (
    <FormDialog isOpen={isOpen} onClose={onClose} width={440} title={isElsewhere ? `Remove ${name} from here?` : `Delete ${name}?`} action={{ label: isElsewhere ? 'Remove' : 'Delete sandbox', variant: 'destructive', onClick: () => onConfirm(count > 0 && also) }}>
      <Text>{isElsewhere ? 'The sandbox and its files stay where it was made. Chats here can no longer use it.' : 'Its workspace and every file in it are removed. Chats that used it keep their history.'}</Text>
      {!isElsewhere && count > 0 && <CheckboxInput label={`Also delete its ${String(count)} ${count === 1 ? 'snapshot' : 'snapshots'}`} value={also} onChange={setAlso} />}
    </FormDialog>
  )
}
