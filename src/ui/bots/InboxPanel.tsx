'use client'

/**
 * The bot inbox, opened on demand: what needs an answer, which bots are working,
 * and the chats with the latest activity.
 */
import { Drawer, DrawerHeader } from '@astryxdesign/core/Drawer'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { avatarOf } from '@/agents/avatar'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { inboxSections, type InboxItem } from './inbox-items'
import { NeedsYouPanel } from './NeedsYouPanel'
import { relativeTime } from './room-time'
import { useBotRoster } from './use-bot-roster'

export function InboxPanel({ isOpen, onClose }: { isOpen: boolean; onClose(): void }) {
  const change = (open: boolean) => { if (!open) onClose() }
  return (
    <Drawer isOpen={isOpen} onOpenChange={change} label="Inbox" width={400}>
      <Layout
        header={<DrawerHeader title="Inbox" onOpenChange={change} />}
        content={<LayoutContent>{isOpen && <InboxBody onClose={onClose} />}</LayoutContent>}
      />
    </Drawer>
  )
}

function InboxBody({ onClose }: { onClose(): void }) {
  const router = useRouter()
  const roster = useBotRoster()
  const { working, recent } = inboxSections(roster)
  const rows = (title: string, items: InboxItem[]) => items.length > 0 && (
    <List header={title} density="compact">
      {items.map((item) => (
        <ListItem
          key={item.href}
          label={item.bot.name}
          description={item.status}
          startContent={<AgentAvatar avatar={avatarOf(item.bot)} size="sm" label={item.bot.name} />}
          endContent={<Text type="supporting" color="secondary">{item.at ? relativeTime(item.at, new Date()) : ''}</Text>}
          href={item.href}
          onClickCapture={(e) => { e.preventDefault(); onClose(); router.push(item.href) }}
        />
      ))}
    </List>
  )
  return (
    <VStack gap={4}>
      <NeedsYouPanel hideWhenEmpty />
      {rows('Working', working)}
      {rows('Recent', recent)}
      {roster.loaded && roster.needs.length === 0 && working.length === 0 && recent.length === 0 && (
        <EmptyState isCompact title="Nothing for you yet" description="When a bot needs your approval or finishes something, it shows here." />
      )}
    </VStack>
  )
}
