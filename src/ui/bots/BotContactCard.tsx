'use client'

/** A bot contact row: avatar, handle, job and presence, with Talk to and settings actions. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Text } from '@astryxdesign/core/Text'
import { Cog6ToothIcon } from '@heroicons/react/24/outline'
import { useState } from 'react'
import { avatarOf } from '@/agents/avatar'
import type { Bot } from '@/api/types'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { EntityCard } from '@/ui/cards/EntityCard'
import { botStatusLabel } from './room-status'
import { BotSettings } from './BotSettings'

export function BotContactCard({ bot, bots, onTalk, onChanged }: {
  bot: Bot
  bots: Bot[]
  onTalk(bot: Bot): void
  onChanged(next: Bot): void
}) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  return (
    <>
      <EntityCard
        title={bot.name}
        leading={<AgentAvatar avatar={avatarOf({ id: bot.id, metadata: {} })} size="sm" />}
        trailing={
          <HStack gap={1}>
            <IconButton label={`Settings for ${bot.name}`} tooltip="Edit contact and room settings" size="sm" variant="ghost" icon={<Icon icon={Cog6ToothIcon} size="sm" />} onClick={() => setSettingsOpen(true)} />
            <Button label={`Talk to ${bot.name}`} size="sm" variant="secondary" onClick={() => onTalk(bot)} />
          </HStack>
        }
      >
        <Text type="supporting" color="secondary">{bot.description ?? 'No description yet.'}</Text>
        <HStack gap={2}>
          <Text type="supporting">@{bot.handle}</Text>
          <Text type="supporting" color="secondary">{botStatusLabel(bot.presence)}</Text>
        </HStack>
      </EntityCard>
      <BotSettings bot={bot} bots={bots} isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} onSaved={onChanged} />
    </>
  )
}
