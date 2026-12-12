'use client'

/**
 * Open problems as dense rows (title in plain words, one line of detail), each with the actions the API offers:
 * Retry / Run now, Open, Stop, Change limit, Dismiss. Used by the Inbox and the Overview.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Item } from '@astryxdesign/core/Item'
import { List } from '@astryxdesign/core/List'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Problem } from '@/api/types'
import { announceProblemsChanged } from '@/problems/use-problems'
import { goToLogin } from '@/chat/use-conversation'
import { settingsHref } from '@/ui/settings/settings-index'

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
  const pathname = usePathname()
  const params = useSearchParams()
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
    const href = hrefFor(problem)
    const disabled = busy === problem.id
    return (
      <HStack gap={1} wrap="wrap">
        {problem.actions.includes('retry') && <Button size="sm" variant="primary" label="Retry" isDisabled={disabled} onClick={() => void run(problem, () => api.retryProblem(problem.id))} />}
        {problem.actions.includes('run_now') && <Button size="sm" variant="primary" label="Run now" isDisabled={disabled} onClick={() => void run(problem, () => api.retryProblem(problem.id))} />}
        {problem.actions.includes('change_limit') && <Button size="sm" variant="primary" label="Change limit" onClick={() => router.replace(settingsHref(pathname, params?.toString() ?? '', 'usage'), { scroll: false })} />}
        {problem.actions.includes('open') && href !== null && <Button size="sm" variant="secondary" label="Open" onClick={() => router.push(href)} />}
        {problem.actions.includes('stop') && problem.session_id !== null && <Button size="sm" variant="secondary" label="Stop" isDisabled={disabled} onClick={() => void run(problem, () => api.cancel(problem.session_id!))} />}
        {problem.actions.includes('dismiss') && <Button size="sm" variant="ghost" label="Dismiss" isDisabled={disabled} onClick={() => void run(problem, () => api.dismissProblem(problem.id))} />}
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
