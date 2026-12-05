'use client'

/**
 * The approval card for `request_sign_in`: the agent needs a login on the shared screen. One card, two choices: "Sign in
 * myself" (Take control opens the screen with control when this page can show it; Done tells the agent they signed in) or
 * "Let <agent> sign in" (username, password and where to keep them go to the API's request route, never into the approval
 * answer or the chat). Skip is always there. A retry says the last login did not work, prefills the username and
 * preselects the second choice. Generic: agent chats and bot chats both render it.
 */
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useContext, useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { OAIApprovalAction } from '@/api/types'
import type { ActionAnswer } from '@/chat/use-conversation'
import { useFocusFirstControl } from './focus'
import { SignInHandoffContext } from './sign-in-handoff'

const PROMPT = /^([\s\S]*?) needs you to sign in to ([^:\n]*?): ([^\n]*)(?:\n(https?:\/\/\S+))?(?:\nLogin: ([A-Z][A-Z0-9_]{0,63}) for (\S+?)(?: \((retry)(?:, as ([^\n]*))?\))?)?$/

export interface SignInRequest {
  agent: string
  site: string
  reason: string
  url: string | null
  /** Present when the person may give the agent a login. */
  login: { name: string; host: string; retry: boolean; username: string } | null
}

/** The agent, site, reason, address and login offer of a `request_sign_in` prompt, or null when it does not parse. */
export function parseSignIn(prompt: string): SignInRequest | null {
  const m = PROMPT.exec(prompt)
  if (m === null) return null
  return {
    agent: m[1]!, site: m[2]!, reason: m[3]!.trim(), url: m[4] ?? null,
    login: m[5] === undefined ? null : { name: m[5], host: m[6]!, retry: m[7] !== undefined, username: m[8] ?? '' },
  }
}

export function SignInCard({ action, request, answer }: {
  action: OAIApprovalAction
  request: SignInRequest
  answer(actionId: string, a: ActionAnswer): Promise<void>
}) {
  const ref = useFocusFirstControl<HTMLElement>()
  const takeControl = useContext(SignInHandoffContext)
  const login = request.login
  const [choice, setChoice] = useState<'self' | 'login'>(login?.retry === true ? 'login' : 'self')
  const [username, setUsername] = useState(login?.username ?? '')
  const [password, setPassword] = useState('')
  const [scope, setScope] = useState<'vault' | 'chat'>('vault')
  const [busy, setBusy] = useState<'approve' | 'deny' | 'give' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canGive = username.trim() !== '' && password.trim().length >= 4

  async function give() {
    if (busy || !canGive) return
    setBusy('give')
    setError(null)
    try {
      await api.answerVaultRequest(action.id, { scope, username, password })
      setPassword('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the login. Try again.')
      setBusy(null)
      return
    }
    try {
      await answer(action.id, { decision: 'approve' })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Saved, but could not send your answer. Try again.')
      setBusy(null)
    }
  }

  async function decide(decision: 'approve' | 'deny') {
    if (busy) return
    setBusy(decision)
    setError(null)
    try {
      await answer(action.id, { decision })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send your answer. Try again.')
      setBusy(null)
    }
  }

  const skip = <Button label="Skip" isLoading={busy === 'deny'} isDisabled={busy === 'approve' || busy === 'give'} onClick={() => void decide('deny')} />
  const sideBySide = login === null || choice === 'self'

  return (
    <Card padding={4} width="100%">
      <VStack ref={ref} gap={3} role="group" aria-label="Sign in needed">
        <Text type="label" weight="semibold">{request.agent} needs to sign in to {request.site}</Text>
        <Text>{request.reason}</Text>
        {request.url !== null && <Text type="supporting" color="secondary">{request.url}</Text>}
        {login !== null && login.retry && <Text role="status" color="secondary">{`That login didn't work on ${request.site}. Check it and try again, or sign in yourself.`}</Text>}
        {login !== null && (
          <RadioList label="How to sign in" value={choice} onChange={v => setChoice(v === 'login' ? 'login' : 'self')}>
            <RadioListItem value="self" label="Sign in myself" description="Take over the screen, sign in, then press Done." />
            <RadioListItem value="login" label={`Let ${request.agent} sign in`} description="Give a username and password. They never go into the chat." />
          </RadioList>
        )}
        {login !== null && choice === 'login' && (
          <>
            <TextInput label="Username" value={username} onChange={setUsername} />
            <TextInput label="Password" type="password" value={password} onChange={setPassword} description="Goes straight to Agentry, never into the chat. The agent types it without seeing it." />
            <RadioList label="Keep it" value={scope} onChange={v => setScope(v === 'chat' ? 'chat' : 'vault')}>
              <RadioListItem value="vault" label="Save to Vault" />
              <RadioListItem value="chat" label="Use for this chat only" />
            </RadioList>
          </>
        )}
        <HStack gap={2} wrap="wrap">
          {sideBySide ? (
            <>
              {takeControl !== null && <Button label="Take control" variant="primary" isDisabled={busy !== null} onClick={takeControl} />}
              <Button label="Done" variant={takeControl === null ? 'primary' : 'secondary'} isLoading={busy === 'approve'} isDisabled={busy === 'deny'} onClick={() => void decide('approve')} />
            </>
          ) : (
            <Button label="Give login" variant="primary" isLoading={busy === 'give'} isDisabled={busy === 'deny' || !canGive} onClick={() => void give()} />
          )}
          {skip}
        </HStack>
        {error && <Text type="supporting" role="alert">{error}</Text>}
      </VStack>
    </Card>
  )
}
