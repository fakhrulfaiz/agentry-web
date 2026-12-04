'use client'

/**
 * The approval card for `secret_request`: the agent asks for a key or token. Save and allow first saves the typed value
 * to the Vault (a new secret starts with no agents; approving grants it to the asking agent in the API), then approves.
 * The value never goes into the approval answer and is cleared from the card once saved.
 */
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Code } from '@astryxdesign/core/Code'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { OAIApprovalAction } from '@/api/types'
import type { ActionAnswer } from '@/chat/use-conversation'
import { useFocusFirstControl } from './focus'

const PROMPT = /^Wants a secret named ([A-Z][A-Z0-9_]{0,63}): ([\s\S]*)$/

/** The secret name and reason of a `secret_request` approval, or null when the prompt is not one. */
export function parseSecretRequest(prompt: string): { name: string; reason: string } | null {
  const match = PROMPT.exec(prompt)
  return match === null ? null : { name: match[1]!, reason: match[2]!.trim() }
}

export function SecretRequestCard({ action, request, answer }: {
  action: OAIApprovalAction
  request: { name: string; reason: string }
  answer(actionId: string, a: ActionAnswer): Promise<void>
}) {
  const ref = useFocusFirstControl<HTMLElement>()
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState<'save' | 'deny' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function saveAndAllow() {
    if (busy || value.trim().length < 4) return
    setBusy('save')
    setError(null)
    try {
      const list = await api.listVaultSecrets()
      const exists = list.data.some(secret => secret.name === request.name)
      await api.saveVaultSecret(request.name, exists ? { value } : { value, agents: [] })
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
          <Text type="label" weight="semibold">Secret needed</Text>
          <Code>{request.name}</Code>
        </HStack>
        <Text>{request.reason}</Text>
        <TextInput label="Value" type="password" value={value} onChange={setValue} description="Saved to your Vault. The agent uses it in commands and never sees it." />
        <HStack gap={2}>
          <Button label="Save and allow" variant="primary" isLoading={busy === 'save'} isDisabled={busy === 'deny' || value.trim().length < 4} onClick={() => void saveAndAllow()} />
          <Button label="Deny" isLoading={busy === 'deny'} isDisabled={busy === 'save'} onClick={() => void deny()} />
        </HStack>
        {error && <Text type="supporting" role="alert">{error}</Text>}
      </VStack>
    </Card>
  )
}
