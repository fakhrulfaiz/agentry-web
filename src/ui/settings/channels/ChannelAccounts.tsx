'use client'

/** The accounts paired on one platform, and pairing another: pick an agent, get a code, send it to the bot. */
import { ChatBubbleLeftRightIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Code } from '@astryxdesign/core/Code'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { ChannelAdapterStatus, ChannelBinding, ChannelPairCode, OAIAgent } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CopyButton } from '@/ui/shared/CopyButton'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function ChannelAccounts({ adapter, bindings, agents, onChanged }: {
  adapter: ChannelAdapterStatus
  bindings: ChannelBinding[]
  agents: OAIAgent[]
  onChanged(): Promise<void>
}) {
  const [agentId, setAgentId] = useState('agentry')
  const [pair, setPair] = useState<{ code: ChannelPairCode; known: string[] } | null>(null)
  const [unlinking, setUnlinking] = useState<ChannelBinding | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const agentName = (id: string | null) => agents.find((agent) => agent.id === id)?.name ?? (id === null || id === 'agentry' ? 'Agentry' : id)
  const chosen = agents.some((agent) => agent.id === agentId) ? agentId : (agents[0]?.id ?? agentId)
  // The code is used up once an account that was not there before appears.
  const isPaired = pair !== null && bindings.some((binding) => !pair.known.includes(binding.id))

  useEffect(() => {
    if (!pair || isPaired) return
    const timer = setInterval(() => {
      if (Date.now() >= pair.code.expires_at * 1000) setPair(null)
      else if (!document.hidden) void onChanged()
    }, 3000)
    return () => clearInterval(timer)
  }, [pair, isPaired, onChanged])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (cause) {
      if (isSignedOut(cause)) return goToLogin()
      setError(cause instanceof ApiError ? cause.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const createCode = () => run(async () => {
    setPair({ code: await api.createChannelPairCode(adapter.id, chosen), known: bindings.map((binding) => binding.id) })
  })
  const unlink = (id: string) => run(async () => {
    await api.unlinkChannel(id)
    setUnlinking(null)
    setPair(null)
    await onChanged()
  })

  const command = pair ? `/pair ${pair.code.code}` : ''

  return (
    <VStack gap={3}>
      <Heading level={3}>Paired accounts</Heading>
      {error !== null && <Banner status="error" title={error} />}
      <SettingList label={`${adapter.name} accounts`}>
        {bindings.map((binding) => (
          <SettingRow
            key={binding.id}
            title={binding.platform_user_id}
            description={`Talks to ${agentName(binding.agent_id)}`}
            control={(
              <HStack gap={2}>
                {binding.session_id && <IconButton label="Open chat" tooltip="Open chat" icon={<Icon icon={ChatBubbleLeftRightIcon} size="sm" />} size="sm" variant="ghost" href={`/chat/${binding.session_id}`} />}
                <Button label="Unlink" size="sm" variant="secondary" isDisabled={busy} onClick={() => setUnlinking(binding)} />
              </HStack>
            )}
          />
        ))}
        {adapter.can_receive_messages && (
          <SettingRow
            title="Pair an account"
            control={(
              <HStack gap={2} vAlign="end" wrap="wrap">
                <Selector label="Agent" isLabelHidden options={agents.map((agent) => ({ value: agent.id, label: agent.name ?? agent.id }))} value={chosen} onChange={setAgentId} isDisabled={agents.length === 0} />
                <Button label="Create pairing code" variant="secondary" isDisabled={busy} onClick={() => void createCode()} />
              </HStack>
            )}
          >
            {pair && !isPaired && (
              <VStack gap={1} role="status">
                <HStack gap={2} vAlign="center">
                  <Text size="xl" weight="semibold"><Code size="inherit">{command}</Code></Text>
                  <CopyButton text={command} label="Copy command" />
                </HStack>
                <Text type="supporting" color="secondary">Send this to the bot before {new Date(pair.code.expires_at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</Text>
              </VStack>
            )}
          </SettingRow>
        )}
      </SettingList>
      <AlertDialog
        isOpen={unlinking !== null}
        onOpenChange={(open) => { if (!open) setUnlinking(null) }}
        title="Unlink this account?"
        description={`${unlinking?.platform_user_id ?? ''} can no longer message Agentry until it is paired again.`}
        actionLabel="Unlink"
        onAction={() => { if (unlinking) void unlink(unlinking.id) }}
        isActionLoading={busy}
      />
    </VStack>
  )
}
