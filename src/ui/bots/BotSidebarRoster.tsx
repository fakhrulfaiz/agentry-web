'use client'

/**
 * Bot mode's messenger contact list: searchable bots, with the
 * shared needs inbox kept quiet when it has nothing to say.
 */
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { List, ListItem } from '@astryxdesign/core/List'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { SideNavItem } from '@astryxdesign/core/SideNav'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { InboxIcon, MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import type { StyleXStyles } from '@stylexjs/stylex'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { avatarOf } from '@/agents/avatar'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { IconTile } from '@/ui/shared/IconTile'
import { botRows } from './bot-rows'
import { InboxPanel } from './InboxPanel'
import { chatHref } from './room-navigation'
import { relativeTime } from './room-time'
import { useBotRoster } from './use-bot-roster'

const styles = stylex.create({
  // A selected contact reads as a quiet grey row, not a solid accent block.
  roster: { '--color-accent-muted': 'var(--color-background-muted)' },
})

/** A section label that starts on the same line as the row icons. */
function sectionLabel(text: string) {
  return <VStack paddingInline={2}><Text type="supporting" color="secondary">{text}</Text></VStack>
}

/** A row's quiet right-hand activity time, omitted before the first message. */
function timeText(iso: string | undefined): string | undefined {
  if (!iso) return undefined
  const label = relativeTime(iso, new Date())
  return label === '' ? undefined : label
}

export function BotSidebarRoster({ pathname, isCollapsed }: { pathname: string | null; isCollapsed: boolean }) {
  const router = useRouter()
  const { bots, rooms, statusByRoomId, lastAtByRoomId, routineByBotId, needs, error, refresh } = useBotRoster()
  const [query, setQuery] = useState('')
  const [inbox, setInbox] = useState(false)

  useEffect(() => {
    const reload = () => { void refresh() }
    window.addEventListener('focus', reload)
    return () => window.removeEventListener('focus', reload)
  }, [refresh])

  const rows = botRows({ bots, rooms, statusByRoomId, lastAtByRoomId, routineByBotId, query })

  if (isCollapsed) {
    return (
      <VStack gap={1}>
        {error !== null && <Banner status="error" title={error} />}
        {rows.map((row) => {
          const href = chatHref(row.bot.id)
          const selected = pathname === href
          return (
            <SideNavItem
              key={row.bot.id}
              label={row.bot.name}
              size="sm"
              href={href}
              icon={<AgentAvatar avatar={avatarOf(row.bot)} size="sm" label={row.bot.name} />}
              isSelected={selected}
              onClick={(e) => { e.preventDefault(); router.push(href) }}
            />
          )
        })}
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
            { label: 'All bots', href: '/bots' },
          ]}
        />
      </HStack>
      {error !== null && <Banner status="error" title={error} />}
      <SideNavItem
        label="Inbox"
        size="sm"
        icon={InboxIcon}
        onClick={() => setInbox(true)}
        {...(needs.length === 0 ? {} : { endContent: <Badge label={needs.length} variant="warning" /> })}
      />
      <List header={sectionLabel('Bots')} density="balanced" xstyle={styles.roster as unknown as StyleXStyles}>
        {rows.map((row) => {
          const time = timeText(row.lastAt)
          const href = chatHref(row.bot.id)
          const selected = pathname === href
          return (
            <ListItem
              key={row.bot.id}
              label={<Text weight="semibold">{row.bot.name}</Text>}
              description={row.subtitle}
              startContent={<AgentAvatar avatar={avatarOf(row.bot)} size="md" label={row.bot.name} />}
              {...(time === undefined ? {} : { endContent: <Text type="supporting" color="secondary">{time}</Text> })}
              href={href}
              isSelected={selected}
              // Item's link row renders an anchor that swallows a plain onClick; capture still reaches it.
              onClickCapture={(e) => { e.preventDefault(); router.push(href) }}
            />
          )
        })}
      </List>
      <InboxPanel isOpen={inbox} onClose={() => setInbox(false)} />
    </VStack>
  )
}
