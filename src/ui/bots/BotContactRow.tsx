'use client'

/** A bot contact: avatar, handle, job and the Talk to action that opens its 1:1 room. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { avatarOf } from '@/agents/avatar'
import type { Bot } from '@/api/types'
import { EntityCard } from '@/ui/cards/EntityCard'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'

export function BotContactRow({ bot, isBusy, onTalk }: { bot: Bot; isBusy: boolean; onTalk: (bot: Bot) => void }) {
  return (
    <EntityCard
      title={bot.name}
      leading={<AgentAvatar avatar={avatarOf({ id: bot.id, metadata: {} })} size="sm" />}
      trailing={<Button label={`Talk to ${bot.name}`} size="sm" variant="secondary" isDisabled={isBusy} onClick={() => onTalk(bot)} />}
    >
      <Text type="supporting" color="secondary">{bot.description ?? 'No description yet.'}</Text>
      <HStack gap={2}>
        <Text type="supporting">@{bot.handle}</Text>
        <Text type="supporting" color="secondary">{bot.presence.replace('_', ' ')}</Text>
      </HStack>
    </EntityCard>
  )
}
