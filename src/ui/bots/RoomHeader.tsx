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
import type { Bot, Room, RoomScreen } from '@/api/types'
import { BotAvatar, BotMoodContext, botMascotOf, moodOf } from './BotAvatar'
import { brainOf, isOutside, type Brain } from '@/coding/brain'
import { BrainButton } from './BrainMark'
import { usePreviewPanel } from '@/preview/store'
import { BROWSER_TITLE, BROWSER_VIEW } from '@/ui/preview/BrowserView'
import { SCREEN_TITLE, SCREEN_VIEW } from '@/ui/preview/ScreenView'
import { useInDesktopApp } from '@/ui/shared/choose-folder'
import { useLocations } from '@/sandboxes/use-locations'
import { ChecklistIcon } from '@/ui/icons/ChecklistIcon'
import { PanelRightIcon } from '@/ui/icons/PanelRightIcon'
import { useIsPhone } from '@/ui/shell/use-is-phone'
import { ChatSwitcher } from './ChatSwitcher'
import { useBotScreen } from './bot-screen'
import { computerOf } from './computer'
import { RoomComputerDialog } from './RoomComputerDialog'
import { botPanel, useBotPanelView } from './panel-store'
import type { RoomStatus } from './room-status'

// The name's heading is in line with the row, not on its own text line.
const styles = stylex.create({ name: { display: 'flex' }, chat: { flexShrink: 1, minInlineSize: 0, overflow: 'hidden' } })

/** How often the list of shared windows is read while the screen is closed. */
const WINDOWS_MS = 15_000

export function RoomHeader({ room, bots, status, queuedCount, chatBrain, hasSession, onStop, isEmpty, onError, onChanged, showSteps, onShowSteps, onScreen }: {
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
  /** The screen for the bot to work on, for the next message. */
  onScreen?(screen: RoomScreen | undefined): void
}) {
  const [computerOpen, setComputerOpen] = useState(false)
  const isPhone = useIsPhone()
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
    ...(room !== null && bot !== undefined ? [{ label: 'Sandbox for this chat', onClick: () => setComputerOpen(true) }] : []),
    ...(onShowSteps !== undefined ? [{ label: showSteps === true ? 'Hide steps' : 'Show steps', onClick: () => onShowSteps(showSteps !== true) }] : []),
    { label: 'All bots', href: '/bots' },
  ]
  // Its computer, always in the same place: a desktop's screen, else the browser it works in, beside the chat.
  // A chat that picked its own computer is not on the bot's desktop.
  const { hasDesktop: desktop, hasComputers, forMessage } = useBotScreen(bot, room, hasSession, WINDOWS_MS, panelView === 'watch')
  useEffect(() => { onScreen?.(forMessage) })

  // On This computer in the desktop app its computer is your own screen; elsewhere, without a Desktop, its browser.
  const inApp = useInDesktopApp()
  const { isComputer } = useLocations()
  const ownScreen = !desktop && bot !== undefined && inApp && isComputer && computerOf(bot).kind === 'server'
  const view = ownScreen ? { key: SCREEN_VIEW, title: SCREEN_TITLE } : { key: BROWSER_VIEW, title: BROWSER_TITLE }
  // With computers of your own to choose from, the panel has them all.
  const inPanel = desktop || (hasComputers && !ownScreen)
  const onComputer = inPanel ? panelView === 'watch' : preview.state.open && preview.state.active === `view:${view.key}`

  const toggleComputer = () => {
    if (inPanel) return botPanel.toggle('watch')
    botPanel.close()
    if (onComputer) preview.actions.close()
    else preview.actions.openView(view.key, view.title)
  }
  const canWatch = inPanel || ownScreen || hasSession
  const filesOpen = preview.state.open && !onComputer
  const toggleFiles = () => { botPanel.close(); preview.actions.toggle() }
  // A phone's row has the bot and its chats; the rest is behind ⋯ by name.
  const phoneItems: DropdownMenuOption[] = [
    ...(bot !== undefined ? [{ label: inPanel || ownScreen ? 'Screen' : 'Its browser', icon: <Icon icon={ComputerDesktopIcon} />, isDisabled: !canWatch, onClick: toggleComputer }] : []),
    { label: 'Files', icon: <Icon icon={PanelRightIcon} />, isDisabled: !hasSession, onClick: toggleFiles },
    { label: 'About this chat', icon: <Icon icon={ChecklistIcon} />, isDisabled: !hasSession, onClick: () => botPanel.toggle('about') },
    { label: 'Inbox', icon: <Icon icon={InboxIcon} />, onClick: () => botPanel.toggle('inbox') },
    { type: 'divider' },
    ...items,
  ]

  return (
    <HStack gap={isPhone ? 1 : 2} vAlign="center" wrap="nowrap" width="100%">
      {bot === undefined ? <Heading level={1}>{title}</Heading> : (
        <Heading level={1} xstyle={styles.name}>
          <Button
            label={`${bot.name} details`}
            tooltip="Bot details"
            variant="ghost"
            icon={<BotMoodContext value={moodOf(status)}><BotAvatar {...botMascotOf(bot)} size="sm" label={bot.name} /></BotMoodContext>}
            onClick={() => botPanel.toggle('details')}
          >
            {title}
          </Button>
        </Heading>
      )}
      {bot !== undefined && !isPhone && <BrainButton brain={brain} onClick={() => botPanel.toggle('details')} />}
      {/* Beside an open panel the chat's name gives way, never the buttons. */}
      {bot !== undefined && room !== null && <HStack xstyle={styles.chat}><ChatSwitcher botId={bot.id} botName={bot.name} room={room} isEmpty={isEmpty} onError={onError} /></HStack>}
      {statusText !== null && <Text type="supporting" color="secondary" textWrap="nowrap">{statusText}</Text>}
      <StackItem size="fill" />
      {!isPhone && <>
      <IconButton
        label="Inbox"
        tooltip="Inbox"
        size="sm"
        variant={panelView === 'inbox' ? 'secondary' : 'ghost'}
        aria-pressed={panelView === 'inbox'}
        icon={<Icon icon={InboxIcon} />}
        onClick={() => botPanel.toggle('inbox')}
      />
      <IconButton
        label={panelView === 'about' ? 'Hide about this chat' : 'About this chat'}
        tooltip={hasSession ? 'To-do, helpers and changes' : 'Send a message first'}
        size="sm"
        variant={panelView === 'about' ? 'secondary' : 'ghost'}
        aria-pressed={panelView === 'about'}
        isDisabled={!hasSession}
        icon={<Icon icon={ChecklistIcon} size="sm" />}
        onClick={() => botPanel.toggle('about')}
      />
      {bot !== undefined && (
        <IconButton
          label={onComputer ? 'Close the screen' : 'Screen'}
          tooltip={inPanel || ownScreen ? 'Screen' : hasSession ? 'Its browser' : 'Send a message first'}
          size="sm"
          variant={onComputer ? 'secondary' : 'ghost'}
          aria-pressed={onComputer}
          isDisabled={!canWatch}
          icon={<Icon icon={ComputerDesktopIcon} />}
          onClick={toggleComputer}
        />
      )}
      <IconButton
        label={preview.state.open ? 'Close workspace panel' : 'Open workspace panel'}
        tooltip={hasSession ? 'Files' : 'Send a message first'}
        size="sm"
        variant={filesOpen ? 'secondary' : 'ghost'}
        aria-pressed={filesOpen}
        isDisabled={!hasSession}
        icon={<Icon icon={PanelRightIcon} size="sm" />}
        onClick={toggleFiles}
      />
      </>}
      {room?.busy === true && !isPhone && <IconButton label="Stop" tooltip="Stop" icon={<Icon icon={StopIcon} size="sm" />} size="sm" variant="secondary" onClick={onStop} />}
      <MoreMenu label="Room options" {...(isPhone ? { presentation: 'bottom-sheet' as const } : { size: 'sm' as const })} alignment="end" items={isPhone ? phoneItems : items} />
      {room !== null && <RoomComputerDialog room={room} isOpen={computerOpen} onClose={() => setComputerOpen(false)} onSaved={onChanged} onError={onError} />}
    </HStack>
  )
}
