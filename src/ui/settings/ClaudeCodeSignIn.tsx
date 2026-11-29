'use client'

/**
 * Plugins, Connectors tab: "Claude Code" card. When the deployment has the helper on, a person signs in with their
 * own Claude subscription so their agents can hand coding tasks to Claude Code in a sandbox. The flow runs in the
 * Agentry API: Sign in opens Anthropic's page, the person pastes the code it shows, and the API seals the token it
 * gets. The token never reaches the browser; the card only shows "Signed in" and the date.
 */
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, isSignedOut, request } from '@/api/client'
import { goToLogin } from '@/chat/use-conversation'
import type { ClaudeCodeSignInStart, ClaudeCodeStatus } from '@/api/types'
import { SECRETS_DISABLED_MESSAGE } from './ConnectorsForm'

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

  useEffect(() => {
    let alive = true
    request<ClaudeCodeStatus>('GET', BASE).then(
      (next) => { if (alive) setStatus(next) },
      (e: unknown) => { if (isSignedOut(e)) goToLogin() },
    )
    return () => { alive = false }
  }, [])

  if (status === null || !status.enabled) return null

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

  return (
    <Card padding={4}>
      <VStack gap={3}>
        <HStack gap={3} vAlign="center" hAlign="between">
          <HStack gap={2} vAlign="center">
            <Heading level={2}>Claude Code</Heading>
            {status.configured && <Text type="supporting" role="status">{signedInOn(status.updated_at)}</Text>}
          </HStack>
          {status.configured && <Button variant="ghost" size="sm" label="Sign out" onClick={() => void signOut()} isDisabled={pending} />}
        </HStack>
        {!status.configured && flow === null && (
          <>
            <Text type="supporting">
              Sign in with your Claude subscription and your agents can hand coding tasks to Claude Code, which runs inside the chat&apos;s sandbox.
            </Text>
            {!status.secrets_enabled && <Text type="supporting" role="status">{SECRETS_DISABLED_MESSAGE}</Text>}
            <HStack>
              <Button variant="primary" label="Sign in to Claude" onClick={() => void start()} isLoading={pending} isDisabled={!status.secrets_enabled} />
            </HStack>
          </>
        )}
        {flow !== null && (
          <form onSubmit={finish} noValidate>
            <VStack gap={3}>
              <Text type="supporting">
                <Link href={flow.url} isExternalLink>Open Anthropic&apos;s sign-in page</Link>, sign in, then paste the code it shows here.
              </Text>
              <TextInput label="Code" htmlName="claude-code" value={code} onChange={(value) => { setCode(value); setError(null) }} />
              <HStack gap={2}>
                <Button type="submit" variant="primary" label="Finish" isLoading={pending} isDisabled={code.trim() === ''} />
                <Button variant="ghost" label="Cancel" onClick={cancel} isDisabled={pending} />
              </HStack>
            </VStack>
          </form>
        )}
        {error !== null && <Text type="supporting" role="alert">{error}</Text>}
      </VStack>
    </Card>
  )
}
