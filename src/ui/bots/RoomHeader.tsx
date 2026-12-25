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
import { ComputerDesktopIcon, InboxIcon, StopIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useState } from 'react'
import type { Bot, Room } from '@/api/types'
import { BotAvatar, botMascotOf } from './BotAvatar'
import { brainOf, isOutside, type Brain } from '@/coding/brain'
import { BrainButton } from './BrainMark'
import { usePreviewPanel } from '@/preview/store'
import { BROWSER_TITLE, BROWSER_VIEW } from '@/ui/preview/BrowserView'
import { SCREEN_TITLE, SCREEN_VIEW } from '@/ui/preview/ScreenView'
import { useInDesktopApp } from '@/ui/shared/choose-folder'
import { useLocations } from '@/sandboxes/use-locations'
import { PanelRightIcon } from '@/ui/icons/PanelRightIcon'
import { ChatSwitcher } from './ChatSwitcher'
import { computerOf } from './computer'
import { RoomComputerDialog } from './RoomComputerDialog'
import { botPanel, useBotPanelView } from './panel-store'
import type { RoomStatus } from './room-status'

const styles = stylex.create({ chat: { flexShrink: 1, minInlineSize: 0, overflow: 'hidden' } })

export function RoomHeader({ room, bots, status, queuedCount, chatBrain, hasSession, onStop, isEmpty, onError, onChanged, showSteps, onShowSteps }: {
  room: Room | null
  bots: Bot[]
  status: RoomStatus
  queuedCount: number
  /** Which external agent this chat runs on (null: none); it stays there when the bot moves. Absent before the first message. */
  chatBrain?: Brain | null | undefined
  /** The workspace panel needs a session; there is none before the first message. */
  hasSession: boolean
  onStop(): void
  isEmpty: boolean
  onError(message: string): void
  /** The chat itself changed (its computer); read it again. */
  onChanged(): void
  /** Whether the bot's tool steps show between what it says. */
  showSteps?: boolean
  onShowSteps?(next: boolean): void
}) {
  const [computerOpen, setComputerOpen] = useState(false)
  const preview = usePreviewPanel()
  const panelView = useBotPanelView()
  const closeWorkspace = preview.actions.close
  // One docked column at a time: opening details or the inbox puts the workspace away.
  useEffect(() => { if (panelView !== null) closeWorkspace() }, [panelView, closeWorkspace])
  const bot = bots.find((candidate) => candidate.id === room?.member_bot_ids[0])
  const title = bot?.name ?? 'Chat'
  const botBrain = bot === undefined ? null : brainOf(bot)
  const brain = chatBrain === undefined || (chatBrain === null && !isOutside(botBrain)) ? botBrain : chatBrain
  const statusText = status === 'available' ? null : [
    status,
    queuedCount > 0 && status !== 'queued' ? ' · queued' : '',
  ].join('')

  const items: DropdownMenuOption[] = [
    ...(bot !== undefined ? [{ label: 'Bot settings', onClick: () => botPanel.open('details') }] : []),
    ...(room !== null && bot !== undefined ? [{ label: 'Computer for this chat', onClick: () => setComputerOpen(true) }] : []),
    ...(onShowSteps !== undefined ? [{ label: showSteps === true ? 'Hide steps' : 'Show steps', onClick: () => onShowSteps(showSteps !== true) }] : []),
    { label: 'All bots', href: '/bots' },
  ]
  // Its computer, always in the same place: a desktop's screen, else the browser it works in, beside the chat.
  // A chat that picked its own computer is not on the bot's desktop.
  const desktop = bot !== undefined && computerOf(bot).kind === 'desktop' && (room?.computer ?? null) === null

  // On This computer in the desktop app its computer is your own screen; elsewhere, without a Desktop, its browser.
  const inApp = useInDesktopApp()
  const { isComputer } = useLocations()
  const ownScreen = !desktop && bot !== undefined && inApp && isComputer && computerOf(bot).kind === 'server'
  const view = ownScreen ? { key: SCREEN_VIEW, title: SCREEN_TITLE } : { key: BROWSER_VIEW, title: BROWSER_TITLE }
  const onComputer = desktop ? panelView === 'watch' : preview.state.open && preview.state.active === `view:${view.key}`

  return (
    <HStack gap={2} vAlign="center" wrap="nowrap">
      {bot === undefined ? <Heading level={1}>{title}</Heading> : (
        <Heading level={1}>
          <Button
            label={`${bot.name} details`}
            tooltip="Bot details"
            variant="ghost"
            icon={<BotAvatar {...botMascotOf(bot)} size="sm" label={bot.name} />}
            onClick={() => botPanel.toggle('details')}
          >
            {title}
          </Button>
        </Heading>
      )}
      {bot !== undefined && <BrainButton brain={brain} onClick={() => botPanel.toggle('details')} />}
      {/* Beside an open panel the chat's name gives way, never the buttons. */}
      {bot !== undefined && room !== null && <HStack xstyle={styles.chat}><ChatSwitcher botId={bot.id} botName={bot.name} room={room} isEmpty={isEmpty} onError={onError} /></HStack>}
      {statusText !== null && <Text type="supporting" color="secondary" textWrap="nowrap">{statusText}</Text>}
      <StackItem size="fill" />
      <IconButton
        label="Inbox"
        tooltip="Inbox"
        size="sm"
        variant="ghost"
        icon={<Icon icon={InboxIcon} />}
        onClick={() => botPanel.toggle('inbox')}
      />
      {bot !== undefined && (
        <IconButton
          label={onComputer ? 'Close its computer' : 'Its computer'}
          tooltip={desktop || ownScreen ? 'Its screen' : hasSession ? 'Its browser' : 'Send a message first'}
          size="sm"
          variant="ghost"
          aria-pressed={onComputer}
          isDisabled={!desktop && !ownScreen && !hasSession}
          icon={<Icon icon={ComputerDesktopIcon} color={onComputer ? 'accent' : undefined} />}
          onClick={() => {
            if (desktop) return botPanel.toggle('watch')
            botPanel.close()
            if (onComputer) preview.actions.close()
            else preview.actions.openView(view.key, view.title)
          }}
        />
      )}
      <IconButton
        label={preview.state.open ? 'Close workspace panel' : 'Open workspace panel'}
        tooltip={hasSession ? 'Files' : 'Send a message first'}
        size="sm"
        variant="ghost"
        isDisabled={!hasSession}
        icon={<Icon icon={PanelRightIcon} size="sm" />}
        onClick={() => { botPanel.close(); preview.actions.toggle() }}
      />
      {room?.busy === true && <IconButton label="Stop" tooltip="Stop" icon={<Icon icon={StopIcon} size="sm" />} size="sm" variant="secondary" onClick={onStop} />}
      <MoreMenu label="Room options" size="sm" alignment="end" items={items} />
      {room !== null && <RoomComputerDialog room={room} isOpen={computerOpen} onClose={() => setComputerOpen(false)} onSaved={onChanged} onError={onError} />}
    </HStack>
  )
}
