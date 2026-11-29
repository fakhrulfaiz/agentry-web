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

export function DeleteEnvironmentDialog({ environmentId, name, isOpen, onClose, onConfirm }: {
  environmentId: string
  name: string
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
    <FormDialog isOpen={isOpen} onClose={onClose} width={440} title={`Delete ${name}?`} action={{ label: 'Delete sandbox', variant: 'destructive', onClick: () => onConfirm(count > 0 && also) }}>
      <Text>Its workspace and every file in it are removed. Chats that used it keep their history.</Text>
      {count > 0 && <CheckboxInput label={`Also delete its ${String(count)} ${count === 1 ? 'snapshot' : 'snapshots'}`} description="Otherwise they are kept and can still start a new sandbox." value={also} onChange={setAlso} />}
    </FormDialog>
  )
}
