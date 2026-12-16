'use client'

/** Asks for the message a manual run starts with (the Trigger's output), and remembers it for next time. */
import { TextArea } from '@astryxdesign/core/TextArea'
import { useEffect, useState } from 'react'
import { FormDialog } from '@/ui/shared/FormDialog'

const key = (workflowId: string) => `agentry.workflow.run-input.${workflowId}`

export function RunDialog({ workflowId, isOpen, onClose, onRun }: { workflowId: string; isOpen: boolean; onClose(): void; onRun(input: string): void }) {
  const [text, setText] = useState('')
  useEffect(() => {
    if (isOpen) setText(window.localStorage.getItem(key(workflowId)) ?? '')
  }, [isOpen, workflowId])
  const run = () => {
    window.localStorage.setItem(key(workflowId), text)
    onRun(text)
  }
  return (
    <FormDialog isOpen={isOpen} onClose={onClose} title="Run" width={520} action={{ label: 'Run', variant: 'primary', onClick: run }}>
      <TextArea label="Message to run with" rows={5} value={text} onChange={setText} />
    </FormDialog>
  )
}
