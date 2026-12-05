'use client'

/**
 * The approval card for `secret_request`: the agent asks for a key or token. Save and allow first saves the typed value
 * to the Vault (a new secret starts with no agents; approving grants it to the asking agent in the API), then approves.
 * The value never goes into the approval answer and is cleared from the card once saved.
 * A login request (`Wants a login named NAME for SITE ...`) asks for username and password and sends them to the API's
 * request route, either to the Vault or for this chat only; a retry says the last one did not work and prefills the username.
 */
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Code } from '@astryxdesign/core/Code'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { OAIApprovalAction } from '@/api/types'
import type { ActionAnswer } from '@/chat/use-conversation'
import { useFocusFirstControl } from './focus'

const PROMPT = /^Wants a secret named ([A-Z][A-Z0-9_]{0,63}): ([\s\S]*)$/
const LOGIN_PROMPT = /^Wants a login named ([A-Z][A-Z0-9_]{0,63}) for (\S+?)(?: \((retry)(?:, as ([^\n]*))?\))?: ([\s\S]*)$/

export interface SecretRequest {
  name: string
  reason: string
  /** Set for a login request. */
  login?: { site: string; retry: boolean; username: string }
}

/** The secret name and reason of a `secret_request` approval (and the login's site), or null when the prompt is not one. */
export function parseSecretRequest(prompt: string): SecretRequest | null {
  const login = LOGIN_PROMPT.exec(prompt)
  if (login !== null) return { name: login[1]!, reason: login[5]!.trim(), login: { site: login[2]!, retry: login[3] !== undefined, username: login[4] ?? '' } }
  const match = PROMPT.exec(prompt)
  return match === null ? null : { name: match[1]!, reason: match[2]!.trim() }
}

export function SecretRequestCard({ action, request, answer }: {
  action: OAIApprovalAction
  request: SecretRequest
  answer(actionId: string, a: ActionAnswer): Promise<void>
}) {
  const ref = useFocusFirstControl<HTMLElement>()
  const [value, setValue] = useState('')
  const [username, setUsername] = useState(request.login?.username ?? '')
  const [scope, setScope] = useState<'vault' | 'chat'>('vault')
  const [busy, setBusy] = useState<'save' | 'deny' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const canSave = value.trim().length >= 4 && (request.login === undefined || username.trim() !== '')

  async function saveAndAllow() {
    if (busy || !canSave) return
    setBusy('save')
    setError(null)
    try {
      if (request.login !== undefined) {
        await api.answerVaultRequest(action.id, { scope, username, password: value })
        setUsername('')
      } else {
        const list = await api.listVaultSecrets()
        const exists = list.data.some(secret => secret.name === request.name)
        await api.saveVaultSecret(request.name, exists ? { value } : { value, agents: [] })
      }
      setValue('')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the secret. Try again.')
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

  async function deny() {
    if (busy) return
    setBusy('deny')
    setError(null)
    try {
      await answer(action.id, { decision: 'deny' })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send your answer. Try again.')
      setBusy(null)
    }
  }

  return (
    <Card padding={4} width="100%">
      <VStack ref={ref} gap={3} role="group" aria-label="Secret needed">
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="label" weight="semibold">{request.login === undefined ? 'Secret needed' : 'Login needed'}</Text>
          <Code>{request.name}</Code>
        </HStack>
        <Text>{request.reason}</Text>
        {request.login !== undefined && request.login.retry && (
          <Text role="status" color="secondary">{`That login didn't work on ${request.login.site}. Check it and try again.`}</Text>
        )}
        {request.login !== undefined && <TextInput label="Site" value={request.login.site} isReadOnly onChange={() => undefined} />}
        {request.login !== undefined && <TextInput label="Username" value={username} onChange={setUsername} />}
        <TextInput
          label={request.login === undefined ? 'Value' : 'Password'}
          type="password"
          value={value}
          onChange={setValue}
          description={request.login === undefined ? 'Saved to your Vault. The agent uses it in commands and never sees it.' : 'Goes straight to Agentry, never into the chat. The agent types it without seeing it.'}
        />
        {request.login !== undefined && (
          <RadioList label="Keep it" value={scope} onChange={v => setScope(v === 'chat' ? 'chat' : 'vault')}>
            <RadioListItem value="vault" label="Save to Vault" />
            <RadioListItem value="chat" label="Use for this chat only" />
          </RadioList>
        )}
        <HStack gap={2}>
          <Button label="Save and allow" variant="primary" isLoading={busy === 'save'} isDisabled={busy === 'deny' || !canSave} onClick={() => void saveAndAllow()} />
          <Button label="Deny" isLoading={busy === 'deny'} isDisabled={busy === 'save'} onClick={() => void deny()} />
        </HStack>
        {error && <Text type="supporting" role="alert">{error}</Text>}
      </VStack>
    </Card>
  )
}
