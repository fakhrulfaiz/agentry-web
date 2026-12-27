'use client'

import { ChevronDownIcon, ChevronUpIcon } from '@heroicons/react/24/outline'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Code } from '@astryxdesign/core/Code'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { ApiError } from '@/api/client'
import type { OAIApprovalAction } from '@/api/types'
import type { ActionAnswer } from '@/chat/use-conversation'
import { announceSkillsChanged } from '@/skills/skills-store'
import { StepIcon } from '@/ui/shared/step-icon'
import { useFocusFirstControl } from './focus'
import { parseSecretRequest, SecretRequestCard } from './SecretRequestCard'
import { SignInCard, parseSignIn } from './SignInCard'

const TITLE = { tool_approval: 'Approval needed', sandbox_escalation: 'Permission needed', user_question: 'Question' } as const

/** Internal tool names with a better title. */
const TOOL_TITLES: Record<string, string> = { use_screen: 'Use your screen', use_computer: 'Use your computer', project_file_save: 'Save to the project' }

/**
 * A heading for an internal tool name (snake_case, no server prefix) that comes with a prompt; `null` when the name should
 * show as it is (a server-prefixed or plain one-word name).
 */
export function friendlyToolTitle(toolName: string | undefined, prompt: string): string | null {
  if (toolName === undefined || prompt.trim() === '' || !/^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(toolName)) return null
  const known = TOOL_TITLES[toolName]
  if (known !== undefined) return known
  const words = toolName.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** What a question about a command or a file is called; the tool's own name says less. */
const COMMON: Record<string, { title: string; kind: string }> = {
  bash: { title: 'Run a command', kind: 'command' }, command_outside_folder: { title: 'Run a command outside the folder', kind: 'command' }, edit: { title: 'Change a file', kind: 'edit' }, file_outside_folder: { title: 'Change a file outside the folder', kind: 'edit' },
}

/** Longer than this, the card shows the first line and opens for the rest. */
const SHORT = 90

/** A tool approval or sandbox escalation: Allow / Deny (a secret request gets its own card). Focus moves to the first control. */
export function ApprovalCard({
  action,
  answer,
  ownerName,
}: {
  action: OAIApprovalAction
  answer(actionId: string, a: ActionAnswer): Promise<void>
  /** The agent or bot this chat runs as, named in the Always allow hint. */
  ownerName?: string | undefined
}) {
  const secret = action.tool_name === 'secret_request' ? parseSecretRequest(action.prompt) : null
  if (secret !== null) return <SecretRequestCard action={action} request={secret} answer={answer} />
  const signIn = action.tool_name === 'request_sign_in' ? parseSignIn(action.prompt) : null
  if (signIn !== null) return <SignInCard action={action} request={signIn} answer={answer} />
  return <AllowDenyCard action={action} answer={answer} ownerName={ownerName} />
}

function AllowDenyCard({
  action,
  answer,
  ownerName,
}: {
  action: OAIApprovalAction
  answer(actionId: string, a: ActionAnswer): Promise<void>
  ownerName: string | undefined
}) {
  const ref = useFocusFirstControl<HTMLElement>()
  const [busy, setBusy] = useState<'approve' | 'always' | 'deny' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const common = action.tool_name === undefined ? undefined : COMMON[action.tool_name]
  const title = common?.title ?? friendlyToolTitle(action.tool_name, action.prompt)
  const isCommand = common?.kind === 'command'
  const text = isCommand ? action.prompt.replace(/^Run(?: outside the folder)?: /, '') : action.prompt
  const isLong = text.length > SHORT || text.includes('\n')

  async function decide(decision: 'approve' | 'deny', remember = false) {
    if (busy) return
    setBusy(remember ? 'always' : decision)
    setError(null)
    try {
      await answer(action.id, remember ? { decision, remember: true } : { decision })
      // An approved skill install lands once the tool runs; refresh the `/` menus now and shortly after.
      if (decision === 'approve' && action.prompt.startsWith('Install skill')) {
        announceSkillsChanged()
        setTimeout(announceSkillsChanged, 4000)
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send your answer. Try again.')
      setBusy(null)
    }
  }

  return (
    <Card padding={3} width="100%">
      <VStack ref={ref} gap={2} role="group" aria-label={TITLE[action.kind]}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          {common !== undefined && <StepIcon kind={common.kind} size={16} />}
          <Text type="label" weight="semibold">
            {title ?? TITLE[action.kind]}
          </Text>
          {title === null && action.tool_name && <Code>{action.tool_name}</Code>}
        </HStack>
        <Text type={isCommand ? 'code' : 'body'} size={isCommand ? 'sm' : undefined} display="block" maxLines={isLong && !isOpen ? (isCommand ? 1 : 2) : 0} hasTruncateTooltip={false}>{text}</Text>
        {action.prompt.startsWith('Install skill') && action.prompt.includes('has scripts') && (
          <Banner status="warning" title="This skill includes scripts that run in your agent's sandbox." />
        )}
        <HStack gap={2} vAlign="center">
          <Button label="Allow" size="sm" variant="primary" isLoading={busy === 'approve'} isDisabled={busy !== null && busy !== 'approve'} onClick={() => void decide('approve')} />
          {action.can_remember === true && (
            <Button
              label="Always allow"
              size="sm"
              variant="ghost"
              tooltip={ownerName ? `Stop asking for this in ${ownerName}` : 'Stop asking for this'}
              isLoading={busy === 'always'}
              isDisabled={busy !== null && busy !== 'always'}
              onClick={() => void decide('approve', true)}
            />
          )}
          <Button label="Deny" size="sm" variant="ghost" isLoading={busy === 'deny'} isDisabled={busy !== null && busy !== 'deny'} onClick={() => void decide('deny')} />
          <StackItem size="fill" />
          {isLong && <Button label={isOpen ? 'Show less' : 'Show all'} tooltip={isOpen ? 'Show less' : 'Show all'} isIconOnly size="sm" variant="ghost" icon={<Icon icon={isOpen ? ChevronUpIcon : ChevronDownIcon} size="sm" />} aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} />}
        </HStack>
        {error && (
          <Text type="supporting" role="alert">
            {error}
          </Text>
        )}
      </VStack>
    </Card>
  )
}
