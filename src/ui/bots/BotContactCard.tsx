'use client'

/** A compact bot contact row: avatar, handle and presence, with Talk to and settings actions. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Text } from '@astryxdesign/core/Text'
import { Cog6ToothIcon } from '@heroicons/react/24/outline'
import { useRouter } from 'next/navigation'
import { avatarOf } from '@/agents/avatar'
import type { Bot } from '@/api/types'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { EntityCard } from '@/ui/cards/EntityCard'
import { botStatusLabel } from './room-status'
import { botPanel } from './panel-store'
import { chatHref } from './room-navigation'

export function BotContactCard({ bot, onTalk }: {
  bot: Bot
  onTalk(bot: Bot): void
}) {
  const router = useRouter()
  return (
    <EntityCard
        title={bot.name}
        leading={<AgentAvatar avatar={avatarOf(bot)} size="sm" label={bot.name} />}
        trailing={
          <HStack gap={1}>
            <IconButton label={`Settings for ${bot.name}`} tooltip="Edit contact and room settings" size="sm" variant="ghost" icon={<Icon icon={Cog6ToothIcon} size="sm" />} onClick={() => { botPanel.open('details'); router.push(chatHref(bot.id)) }} />
            <Button label={`Talk to ${bot.name}`} size="sm" variant="secondary" onClick={() => onTalk(bot)} />
          </HStack>
        }
        footer={
          <HStack gap={2}>
            <Text type="supporting">@{bot.handle}</Text>
            <Text type="supporting" color="secondary">{botStatusLabel(bot.presence)}</Text>
          </HStack>
        }
    />
  )
}
