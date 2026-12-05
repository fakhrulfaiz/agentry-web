'use client'

/** A compact bot contact card: avatar, handle, department and presence, with Talk to and a three-dot menu. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import type { Bot, BotComputer, BotDepartment } from '@/api/types'
import { EntityCard } from '@/ui/cards/EntityCard'
import { BotAvatar, botMascotOf } from './BotAvatar'
import { BotMenu } from './BotMenu'
import { ComputerBadge } from './ComputerBadge'
import { botStatusLabel } from './room-status'

export function BotContactCard({ bot, departments, computer, onTalk, onError }: {
  bot: Bot
  /** The bot's row from the computers list, for its state badge. */
  computer?: BotComputer | undefined
  departments: readonly BotDepartment[]
  onTalk(bot: Bot): void
  onError?(message: string): void
}) {
  const place = bot.crowned === true ? 'Crowned' : departments.find((row) => row.id === bot.department_id)?.name ?? 'Bots'
  return (
    <EntityCard
      title={bot.crowned === true ? `👑 ${bot.name}` : bot.name}
      leading={<BotAvatar {...botMascotOf(bot)} size="sm" label={bot.name} />}
      trailing={
        <HStack gap={1}>
          <BotMenu bot={bot} departments={departments} {...(onError === undefined ? {} : { onError })} />
          <Button label={`Talk to ${bot.name}`} size="sm" variant="secondary" onClick={() => onTalk(bot)} />
        </HStack>
      }
      footer={
        <HStack gap={2}>
          <Text type="supporting">@{bot.handle}</Text>
          <Text type="supporting" color="secondary">{place}</Text>
          <Text type="supporting" color="secondary">{botStatusLabel(bot.presence)}</Text>
          <ComputerBadge row={computer} />
        </HStack>
      }
    />
  )
}
