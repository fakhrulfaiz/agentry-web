'use client'

/** Composer chip showing the level this chat asks at (Ask / Edits / Full access); changing it affects this chat only. Generic: any session id. */
import { Selector } from '@astryxdesign/core/Selector'
import { useEffect, useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { ApprovalMode } from '@/api/types'
import { approvalModeOf } from '@/approvals/levels'

const USE_AGENT = 'agent'
const OPTIONS = [
  { value: 'ask', label: 'Ask', description: 'Asks before commands, file changes and apps.' },
  { value: 'edits', label: 'Edits', description: 'Changes files without asking; still asks before commands.' },
  { value: 'full', label: 'Full access', description: 'Never asks, except to sign in, use a secret, publish or use your own computer.' },
  { value: USE_AGENT, label: "Use agent's setting", description: 'Go back to what the agent is set to.' },
]

export function ApprovalLevelChip({ sessionId, mode, onError }: {
  sessionId: string
  /** The level the chat runs at now. */
  mode: ApprovalMode | undefined
  onError?(message: string): void
}) {
  const [value, setValue] = useState<ApprovalMode>(approvalModeOf(mode))
  useEffect(() => setValue(approvalModeOf(mode)), [mode, sessionId])

  async function change(next: string) {
    const body: ApprovalMode | null = next === USE_AGENT ? null : approvalModeOf(next)
    try {
      const session = await api.setSessionApprovalMode(sessionId, body)
      setValue(approvalModeOf(session.approval_mode ?? body))
    } catch (e) {
      onError?.(e instanceof ApiError ? e.message : 'Could not change the approval level.')
    }
  }

  return (
    <Selector
      label="Approvals for this chat"
      isLabelHidden
      size="sm"
      variant="ghost"
      options={OPTIONS}
      value={value}
      onChange={(next) => void change(next)}
    />
  )
}
