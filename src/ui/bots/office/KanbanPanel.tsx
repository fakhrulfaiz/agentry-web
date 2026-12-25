'use client'

/** The Kanban board as a panel over the office: the cards by column, each opening its drawer, and New card. */
import { PlusIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import Link from 'next/link'
import { useEffect, useRef } from 'react'
import type { KanbanCard } from '@/api/types'
import { groupCards, type WallColumnDef } from './kanban-wall'
import { OfficePanel } from './OfficePanel'

const styles = stylex.create({ scroll: { overflowY: 'auto', flexGrow: 1, minHeight: 0 } })

export function KanbanPanel({ cards, botName, error, focus, onOpen, onNew, onClose }: {
  /** The cards of the current bots. */
  cards: readonly KanbanCard[]
  botName(botId: string): string
  /** The board's error, when its list failed. */
  error: string | null
  /** A column to bring into view when the panel opens. */
  focus?: WallColumnDef['id']
  onOpen(cardId: string): void
  onNew(): void
  onClose(): void
}) {
  const groups = groupCards(cards).filter((group) => group.cards.length > 0)
  const focused = useRef<HTMLDivElement>(null)
  useEffect(() => {
    focused.current?.scrollIntoView?.({ block: 'start' })
  }, [focus])
  return (
    <OfficePanel
      label="Kanban"
      title="Kanban"
      extra={
        <HStack gap={2} vAlign="center">
          <Button label="New card" icon={<Icon icon={PlusIcon} size="sm" />} size="sm" variant="secondary" onClick={onNew} />
          <Link href="/bots/kanban">Open board</Link>
        </HStack>
      }
      onClose={onClose}
    >
      {error !== null && <Banner status="error" title={error} />}
      <VStack gap={3} xstyle={styles.scroll}>
        {groups.map((group) => (
          <div key={group.id} ref={group.id === focus ? focused : undefined}>
            <VStack gap={1}>
              <Text type="supporting" color="secondary">{group.label} · {group.cards.length}</Text>
              <List density="compact">
                {group.cards.map((card) => (
                  <ListItem
                    key={card.id}
                    label={card.title}
                    description={[card.needs_you === true ? 'Needs you' : '', card.assignee === null ? '' : botName(card.assignee), card.status === 'blocked' ? (card.blocked_reason ?? '') : ''].filter(Boolean).join(' · ')}
                    onClick={() => onOpen(card.id)}
                  />
                ))}
              </List>
            </VStack>
          </div>
        ))}
      </VStack>
    </OfficePanel>
  )
}
