'use client'

/**
 * The compact header of one bot room: who you are talking to, its live status,
 * and the few actions that belong to the room rather than to a message.
 */
import { Button } from '@astryxdesign/core/Button'
import type { DropdownMenuOption } from '@astryxdesign/core/DropdownMenu'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { InboxIcon, PencilIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { useState } from 'react'
import { avatarOf } from '@/agents/avatar'
import type { Bot, Room } from '@/api/types'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { IconTile } from '@/ui/shared/IconTile'
import { usePreviewPanel } from '@/preview/store'
import { ChatEnvironmentChip } from '@/ui/chat/ChatEnvironmentChip'
import { PanelRightIcon } from '@/ui/icons/PanelRightIcon'
import { BotSettings } from './BotSettings'
import { InboxPanel } from './InboxPanel'
import { roomTitle, type RoomStatus } from './room-status'

export function RoomHeader({ room, bots, responder, targets, status, queuedCount, model, hasSession, onHandoff, onStop, onBotSaved }: {
  room: Room | null
  bots: Bot[]
  responder: Bot | undefined
  targets: Bot[]
  status: RoomStatus
  queuedCount: number
  model: string | undefined
  /** The workspace panel needs a session; there is none before the first message. */
  hasSession: boolean
  onHandoff(botId: string): void
  onStop(): void
  onBotSaved(): void
}) {
  const [editing, setEditing] = useState(false)
  const [inbox, setInbox] = useState(false)
  const preview = usePreviewPanel()
  const isGroup = room?.kind === 'group'
  const bot = isGroup ? undefined : bots.find((candidate) =>
    candidate.id === (room?.active_bot_id ?? room?.lead_bot_id ?? room?.member_bot_ids[0]),
  )
  const title = isGroup ? roomTitle(room, bots) : bot?.name ?? 'Chat'
  const statusText = status === 'available' ? null : [
    isGroup && responder !== undefined ? `${responder.name} · ` : '',
    status,
    queuedCount > 0 && status !== 'queued' ? ' · queued' : '',
  ].join('')

  const items: DropdownMenuOption[] = [
    ...targets.map((target) => ({ label: `Hand off to ${target.name}`, onClick: () => onHandoff(target.id) })),
    ...(bot !== undefined ? [{ label: 'Bot settings', onClick: () => setEditing(true) }] : []),
    { label: 'All bots', href: '/bots' },
  ]

  return (
    <HStack gap={2} vAlign="center">
      {isGroup
        ? <IconTile icon={UserGroupIcon} hue="slate" size="sm" label={title} />
        : bot !== undefined && <AgentAvatar avatar={avatarOf(bot)} size="sm" label={bot.name} />}
      <Heading level={1}>{title}</Heading>
      {bot !== undefined && (
        <IconButton
          label={`Edit ${bot.name}`}
          tooltip={`Edit ${bot.name}`}
          size="sm"
          variant="ghost"
          icon={<Icon icon={PencilIcon} />}
          onClick={() => setEditing(true)}
        />
      )}
      {statusText !== null && <Text type="supporting" color="secondary">{statusText}</Text>}
      <StackItem size="fill" />
      {model !== undefined && <Token label={model} size="sm" />}
      {bot !== undefined && (
        <ChatEnvironmentChip environment={bot.environment_id ? { type: 'sandbox', environment_id: bot.environment_id } : undefined} />
      )}
      <IconButton
        label="Inbox"
        tooltip="Inbox"
        size="sm"
        variant="ghost"
        icon={<Icon icon={InboxIcon} />}
        onClick={() => { preview.actions.close(); setInbox(true) }}
      />
      <IconButton
        label={preview.state.open ? 'Close workspace panel' : 'Open workspace panel'}
        tooltip={hasSession ? 'Workspace: files, browser and terminal' : 'Send a message first'}
        size="sm"
        variant="ghost"
        isDisabled={!hasSession}
        icon={<Icon icon={PanelRightIcon} size="sm" />}
        onClick={preview.actions.toggle}
      />
      <InboxPanel isOpen={inbox} onClose={() => setInbox(false)} />
      {room?.busy === true && <Button label="Stop" size="sm" variant="secondary" onClick={onStop} />}
      <MoreMenu label="Room options" size="sm" alignment="end" items={items} />
      {bot !== undefined && (
        <BotSettings
          bot={bot}
          bots={bots}
          isOpen={editing}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); onBotSaved() }}
        />
      )}
    </HStack>
  )
}
