'use client'

/**
 * Bot mode's messenger contact list: searchable bots and group rooms, with the
 * shared needs inbox kept quiet when it has nothing to say.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { List, ListItem } from '@astryxdesign/core/List'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { SideNavItem } from '@astryxdesign/core/SideNav'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { MagnifyingGlassIcon, PlusIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import type { StyleXStyles } from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, isSignedOut } from '@/api/client'
import type { Bot } from '@/api/types'
import { avatarOf } from '@/agents/avatar'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { goToLogin } from '@/chat/use-conversation'
import { IconTile } from '@/ui/shared/IconTile'
import { botRows } from './bot-rows'
import { announceBotRosterChanged } from './bot-roster-events'
import { NeedsYouPanel } from './NeedsYouPanel'
import { openPrivateRoom } from './room-navigation'
import { relativeTime } from './room-time'
import { roomTitle } from './room-status'
import { useBotRoster } from './use-bot-roster'

const styles = stylex.create({
  // A selected contact reads as a quiet grey row, not a solid accent block.
  roster: { '--color-accent-muted': 'var(--color-background-muted)' },
})

/** A section label that starts on the same line as the row icons. */
function sectionLabel(text: string) {
  return <VStack paddingInline={2}><Text type="supporting" color="secondary">{text}</Text></VStack>
}

/** A room row's quiet right-hand activity time, omitted before the first message. */
function timeText(iso: string | undefined): string | undefined {
  if (!iso) return undefined
  const label = relativeTime(iso, new Date())
  return label === '' ? undefined : label
}

export function BotSidebarRoster({ pathname, isCollapsed }: { pathname: string | null; isCollapsed: boolean }) {
  const router = useRouter()
  const { bots, rooms, statusByRoomId, lastAtByRoomId, routineByBotId, error, refresh } = useBotRoster()
  const [query, setQuery] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  // Once a room is opening, a double click must not create a second one; the
  // successful path navigates away, and only a failure re-enables the row.
  const openingRef = useRef<string | null>(null)

  useEffect(() => {
    const reload = () => { void refresh() }
    window.addEventListener('focus', reload)
    return () => window.removeEventListener('focus', reload)
  }, [refresh])

  const open = useCallback((bot: Bot) => {
    if (openingRef.current !== null) return
    openingRef.current = bot.id
    void (async () => {
      try {
        const id = await openPrivateRoom(bot, rooms)
        announceBotRosterChanged()
        router.push(`/bots/rooms/${encodeURIComponent(id)}`)
      } catch (err) {
        openingRef.current = null
        if (isSignedOut(err)) return goToLogin()
        setActionError(err instanceof ApiError ? err.message : `Could not open a room with ${bot.name}.`)
        void refresh()
      }
    })()
  }, [rooms, router, refresh])

  const rows = botRows({ bots, rooms, statusByRoomId, lastAtByRoomId, routineByBotId, query })
  const needle = query.trim().toLowerCase()
  const groups = rooms.filter((room) => room.kind === 'group' && roomTitle(room, bots).toLowerCase().includes(needle))
  const shownError = actionError ?? error

  if (isCollapsed) {
    return (
      <VStack gap={1}>
        {shownError !== null && <Banner status="error" title={shownError} />}
        {rows.map((row) => {
          const selected = row.roomId !== null && pathname === `/bots/rooms/${row.roomId}`
          return (
            <SideNavItem
              key={row.bot.id}
              label={row.bot.name}
              size="sm"
              href={row.roomId === null ? '/bots' : `/bots/rooms/${encodeURIComponent(row.roomId)}`}
              icon={<AgentAvatar avatar={avatarOf(row.bot)} size="sm" label={row.bot.name} />}
              isSelected={selected}
              onClick={(e) => {
                e.preventDefault()
                if (row.roomId !== null) router.push(`/bots/rooms/${encodeURIComponent(row.roomId)}`)
                else open(row.bot)
              }}
            />
          )
        })}
        {groups.map((room) => (
          <SideNavItem
            key={room.id}
            label={roomTitle(room, bots)}
            size="sm"
            icon={UserGroupIcon}
            href={`/bots/rooms/${encodeURIComponent(room.id)}`}
            isSelected={pathname === `/bots/rooms/${room.id}`}
          />
        ))}
      </VStack>
    )
  }

  return (
    <VStack gap={2}>
      <HStack gap={1} width="100%" vAlign="center">
        <TextInput
          label="Search bots"
          isLabelHidden
          placeholder="Search"
          startIcon={MagnifyingGlassIcon}
          size="sm"
          hasClear
          width="100%"
          value={query}
          onChange={setQuery}
        />
        <MoreMenu
          label="New"
          size="sm"
          icon={<PlusIcon />}
          items={[
            { label: 'Make a bot from an agent', href: '/agents' },
            { label: 'All bots and rooms', href: '/bots' },
          ]}
        />
      </HStack>
      {shownError !== null && <Banner status="error" title={shownError} />}
      <List header={sectionLabel('Bots')} density="balanced" xstyle={styles.roster as unknown as StyleXStyles}>
        {rows.map((row) => {
          const time = timeText(row.lastAt)
          const selected = row.roomId !== null && pathname === `/bots/rooms/${row.roomId}`
          return (
            <ListItem
              key={row.bot.id}
              label={<Text weight="semibold">{row.bot.name}</Text>}
              description={row.subtitle}
              startContent={<AgentAvatar avatar={avatarOf(row.bot)} size="md" label={row.bot.name} />}
              {...(time === undefined ? {} : { endContent: <Text type="supporting" color="secondary">{time}</Text> })}
              href={row.roomId === null ? '/bots' : `/bots/rooms/${encodeURIComponent(row.roomId)}`}
              isSelected={selected}
              // Item's link row renders an anchor that swallows a plain onClick;
              // capture still reaches it, so a room row never navigates away first.
              onClickCapture={(e) => {
                e.preventDefault()
                if (row.roomId !== null) router.push(`/bots/rooms/${encodeURIComponent(row.roomId)}`)
                else open(row.bot)
              }}
            />
          )
        })}
      </List>
      {groups.length > 0 && (
        <List header={sectionLabel('Rooms')} density="balanced" xstyle={styles.roster as unknown as StyleXStyles}>
          {groups.map((room) => {
            const time = timeText(lastAtByRoomId[room.id])
            const status = statusByRoomId[room.id] ?? 'available'
            const description = status === 'needs you'
              ? 'Needs your approval'
              : status === 'available'
                ? `${room.member_bot_ids.length} bots`
                : status
            return (
              <ListItem
                key={room.id}
                label={<Text weight="semibold">{roomTitle(room, bots)}</Text>}
                description={description}
                startContent={<IconTile icon={UserGroupIcon} hue="slate" size="md" />}
                {...(time === undefined ? {} : { endContent: <Text type="supporting" color="secondary">{time}</Text> })}
                href={`/bots/rooms/${encodeURIComponent(room.id)}`}
                isSelected={pathname === `/bots/rooms/${room.id}`}
                onClickCapture={(e) => { e.preventDefault(); router.push(`/bots/rooms/${encodeURIComponent(room.id)}`) }}
              />
            )
          })}
        </List>
      )}
      <NeedsYouPanel hideWhenEmpty />
    </VStack>
  )
}
