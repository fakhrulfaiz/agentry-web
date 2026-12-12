'use client'

/**
 * Plugins, Connect agents tab: the "Claude Code" card (what it is, where it runs, which agents use it, sign-in). When the deployment has the helper on, a person signs in with their
 * own Claude subscription so their agents can hand coding tasks to Claude Code in a sandbox. The flow runs in the
 * Agentry API: Sign in opens Anthropic's page, the person pastes the code it shows, and the API seals the token it
 * gets. The token never reaches the browser; the card only shows "Signed in" and the date.
 */
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Divider } from '@astryxdesign/core/Divider'
import { StackItem } from '@astryxdesign/core/Layout'
import { HStack } from '@astryxdesign/core/HStack'
import { Link } from '@astryxdesign/core/Link'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, isSignedOut, request } from '@/api/client'
import { goToLogin } from '@/chat/use-conversation'
import type { ClaudeCodeSignInStart, ClaudeCodeStatus } from '@/api/types'
import { AppLogo } from '@/ui/shared/AppLogo'
import { SECRETS_DISABLED_MESSAGE } from './ConnectorsForm'

/** The id that stands for Claude Code in an agent's Choose list (the API's `delegate_id`). */
const CLAUDE_CODE_ID = 'claude-code'

const BASE = '/api/agentry/agents/connectors/claude-code'

function signedInOn(seconds: number | null): string {
  return seconds === null ? 'Signed in' : `Signed in · ${new Date(seconds * 1000).toLocaleDateString()}`
}

/** What went wrong, in words for the person (the API's own messages are already readable). */
export function signInProblem(error: unknown): string {
  if (error instanceof ApiError && error.code.startsWith('claude_sign_in_')) return error.message
  if (error instanceof ApiError && error.code === 'secrets_disabled') return SECRETS_DISABLED_MESSAGE
  return 'Could not sign in to Claude. Try again.'
}

export function ClaudeCodeSignIn() {
  const [status, setStatus] = useState<ClaudeCodeStatus | null>(null)
  const [flow, setFlow] = useState<ClaudeCodeSignInStart | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const [usedBy, setUsedBy] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    // How many agents hand work to Claude Code: subagents on and delegation Any, or Choose with its id.
    api.listAgents().then(
      (page) => {
        if (!alive) return
        setUsedBy((page.data ?? []).filter((a) => a.built_in !== true && a.multi_agent?.enabled === true && (a.delegation?.mode === 'any' || a.delegation == null || (a.delegation.mode === 'choose' && a.delegation.agent_ids.includes(CLAUDE_CODE_ID)))).length)
      },
      () => { if (alive) setUsedBy(0) },
    )
    request<ClaudeCodeStatus>('GET', BASE).then(
      (next) => { if (alive) setStatus(next) },
      (e: unknown) => { if (isSignedOut(e)) goToLogin() },
    )
    return () => { alive = false }
  }, [])

  if (status === null) return null
  if (!status.enabled) return <Text type="supporting" color="secondary">Claude Code is turned off on this server. An admin turns it on with AGENTRY_CLAUDE_CODE=1 in the API.</Text>

  async function act(run: () => Promise<void>) {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      await run()
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(signInProblem(e))
    }
    setPending(false)
  }

  const start = () => act(async () => {
    setFlow(await request<ClaudeCodeSignInStart>('POST', `${BASE}/sign-in`))
  })
  const finish = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (flow === null) return
    void act(async () => {
      setStatus(await request<ClaudeCodeStatus>('POST', `${BASE}/sign-in/complete`, { id: flow.id, code }))
      setFlow(null)
      setCode('')
    })
  }
  const cancel = () => {
    if (flow !== null) void request('DELETE', `${BASE}/sign-in/${encodeURIComponent(flow.id)}`).catch(() => undefined)
    setFlow(null)
    setCode('')
    setError(null)
  }
  const signOut = () => act(async () => {
    setStatus(await request<ClaudeCodeStatus>('DELETE', BASE))
  })

  const steps = flow !== null
  return (
    <Card padding={3}>
      <VStack gap={3}>
        <HStack gap={3} vAlign="center">
          <AppLogo slug="claude" name="Claude Code" size={32} />
          <StackItem size="fill">
            <VStack gap={0.5}>
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Text weight="semibold">Claude Code</Text>
                <StatusDot variant={status.configured ? 'success' : 'neutral'} label={status.configured ? 'Signed in' : 'Not signed in'} />
                <Text type="supporting" color="secondary" role="status">
                  {status.configured ? (status.updated_at === null ? 'Signed in' : signedInOn(status.updated_at)) : 'Not signed in'}
                </Text>
              </HStack>
              <Text type="supporting" color="secondary">
                Runs in the chat&apos;s sandbox with your Claude subscription. {usedBy === null ? '' : usedBy === 0 ? 'No agents use it yet' : `Used by ${String(usedBy)} agent${usedBy === 1 ? '' : 's'}`}{usedBy === null ? '' : ' · '}<Link href="/agents">Choose agents</Link>
              </Text>
            </VStack>
          </StackItem>
          {status.configured
            ? <Button variant="ghost" size="sm" label="Sign out" onClick={() => void signOut()} isDisabled={pending} />
            : !steps && <Button variant="primary" size="sm" label="Sign in" aria-label="Sign in to Claude" onClick={() => void start()} isLoading={pending} isDisabled={!status.secrets_enabled} />}
        </HStack>
        {!status.configured && !status.secrets_enabled && <Text type="supporting" role="status">{SECRETS_DISABLED_MESSAGE}</Text>}

        {steps && (
          <form onSubmit={finish} noValidate>
            <VStack gap={3}>
              <Divider />
              {/* A real sequence, so it is numbered. */}
              <HStack gap={3} vAlign="center" wrap="wrap">
                <Text weight="semibold" color="secondary">1</Text>
                <StackItem size="fill"><Text>Sign in on Anthropic&apos;s page</Text></StackItem>
                <Button variant="secondary" size="sm" label="Open sign-in page" href={flow.url} target="_blank" rel="noopener noreferrer" />
              </HStack>
              <HStack gap={3} vAlign="start">
                <Text weight="semibold" color="secondary">2</Text>
                <StackItem size="fill">
                  <TextInput label="Paste the code it shows" htmlName="claude-code" value={code} onChange={(value) => { setCode(value); setError(null) }} />
                </StackItem>
              </HStack>
              <HStack gap={2} hAlign="end">
                <Button variant="ghost" label="Cancel" onClick={cancel} isDisabled={pending} />
                <Button type="submit" variant="primary" label="Finish sign-in" isLoading={pending} isDisabled={code.trim() === ''} />
              </HStack>
            </VStack>
          </form>
        )}
        {error !== null && <Text type="supporting" role="alert">{error}</Text>}
      </VStack>
    </Card>
  )
}
