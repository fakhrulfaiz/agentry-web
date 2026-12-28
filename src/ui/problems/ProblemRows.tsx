'use client'

/**
 * Open problems as dense rows (title in plain words, one line of detail), each with the actions the API offers:
 * Retry / Run now, Open, Stop, Change limit, Dismiss. Used by the Inbox and the Overview.
 */
import { ArrowTopRightOnSquareIcon, StopIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Item } from '@astryxdesign/core/Item'
import { List } from '@astryxdesign/core/List'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Problem } from '@/api/types'
import { announceProblemsChanged } from '@/problems/use-problems'
import { goToLogin } from '@/chat/use-conversation'
import { showSettings } from '@/ui/settings/settings-index'

/** The Memory page of an agent that cannot learn; it is no matter of one chat. */
const memoryHref = (problem: Problem): string | null =>
  problem.kind === 'learning_failed' && problem.agent_id !== null ? `${problem.bot_id === null ? '' : '/bots'}/memory?agent=${encodeURIComponent(problem.agent_id)}` : null

/** Where "Open" goes: a chat, else the scheduled tasks. */
export function defaultProblemHref(problem: Problem): string | null {
  if (problem.session_id !== null) return `/c/${encodeURIComponent(problem.session_id)}`
  if (problem.task_id !== null) return '/scheduled'
  return null
}

export function ProblemRows({ problems, label = 'Problems', hrefFor = defaultProblemHref, onChanged }: {
  problems: readonly Problem[]
  label?: string
  /** Overrides where Open goes (the bot pages open the bot's chat). */
  hrefFor?: (problem: Problem) => string | null
  onChanged?: () => void
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (problem: Problem, call: () => Promise<unknown>) => {
    setBusy(problem.id)
    setError(null)
    try {
      await call()
      announceProblemsChanged()
      onChanged?.()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'That did not work. Try again.')
    } finally {
      setBusy(null)
    }
  }

  const buttons = (problem: Problem) => {
    const href = memoryHref(problem) ?? hrefFor(problem)
    const disabled = busy === problem.id
    return (
      <HStack gap={1} wrap="wrap">
        {problem.actions.includes('retry') && <Button size="sm" variant="primary" label="Retry" isDisabled={disabled} onClick={() => void run(problem, () => api.retryProblem(problem.id))} />}
        {problem.actions.includes('run_now') && <Button size="sm" variant="primary" label="Run now" isDisabled={disabled} onClick={() => void run(problem, () => api.retryProblem(problem.id))} />}
        {problem.actions.includes('change_limit') && <Button size="sm" variant="primary" label="Change limit" onClick={() => showSettings('usage')} />}
        {problem.actions.includes('open') && href !== null && <IconButton size="sm" variant="ghost" label="Open" tooltip="Open" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} onClick={() => router.push(href)} />}
        {problem.actions.includes('stop') && problem.session_id !== null && <IconButton size="sm" variant="ghost" label="Stop" tooltip="Stop" icon={<Icon icon={StopIcon} size="sm" />} isDisabled={disabled} onClick={() => void run(problem, () => api.cancel(problem.session_id!))} />}
        {problem.actions.includes('dismiss') && <IconButton size="sm" variant="ghost" label="Dismiss" tooltip="Dismiss" icon={<Icon icon={XMarkIcon} size="sm" />} isDisabled={disabled} onClick={() => void run(problem, () => api.dismissProblem(problem.id))} />}
      </HStack>
    )
  }

  return (
    <>
      {error !== null && <Banner status="error" title={error} />}
      <List aria-label={label} density="compact" hasDividers>
        {problems.map((problem) => (
          <Item key={problem.id} as="li" label={problem.title} description={problem.detail ?? undefined} endContent={buttons(problem)} />
        ))}
      </List>
    </>
  )
}
