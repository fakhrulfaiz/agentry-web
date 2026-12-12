'use client'

/**
 * The board: one column per status, cards you can click (opens the drawer) or drag to another column. Dropping
 * hands the move to the page, which asks for any summary, reason or time first. Buttons in the drawer do the same
 * moves, so dragging is never the only way.
 */
import { Badge } from '@astryxdesign/core/Badge'
import { ClickableCard } from '@astryxdesign/core/ClickableCard'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import type { KanbanCard, KanbanStatus, OAIAgent } from '@/api/types'
import { COLUMNS, bucketCards, dragAction, type Column, type DragAction } from '@/kanban/columns'

const styles = stylex.create({
  scroller: { display: 'flex', gap: '0.75rem', overflowX: 'auto', paddingBottom: '0.5rem', alignItems: 'flex-start' },
  column: { flex: '0 0 248px', minHeight: '8rem', padding: '0.5rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-background-muted)' },
  over: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--color-border-focus)' },
  draggable: { cursor: 'grab' },
})

/** `done/total` of a card's parents that are finished, or `null` without parents. A parent not in `byId` is a hidden archived one. */
export function parentProgress(card: KanbanCard, byId: ReadonlyMap<string, KanbanCard>): string | null {
  if (card.parents.length === 0) return null
  const done = card.parents.filter(id => { const s = byId.get(id)?.status; return s === undefined || s === 'done' || s === 'archived' }).length
  return `${String(done)}/${String(card.parents.length)} parents`
}

function CardView({ card, agents, byId, onOpen }: { card: KanbanCard; agents: readonly OAIAgent[]; byId: ReadonlyMap<string, KanbanCard>; onOpen(card: KanbanCard): void }) {
  const agent = card.assignee === null ? 'Unassigned' : (agents.find(a => a.id === card.assignee)?.name ?? card.assignee)
  const progress = parentProgress(card, byId)
  return (
    <div
      draggable
      onDragStart={event => { event.dataTransfer.setData('text/plain', card.id); event.dataTransfer.effectAllowed = 'move' }}
      {...stylex.props(styles.draggable)}
    >
      <ClickableCard label={card.title} onClick={() => onOpen(card)} padding={3} width="100%">
        <VStack gap={1}>
          <Text weight="medium">{card.title}</Text>
          <HStack gap={2} wrap="wrap" align="center">
            <Text type="supporting" color="secondary">{agent}</Text>
            {progress !== null && <Text type="supporting" color="secondary">{progress}</Text>}
            {card.priority > 0 && <Badge label={`P${String(card.priority)}`} variant="neutral" />}
          </HStack>
          {card.status === 'blocked' && card.blocked_reason !== null && <Text type="supporting" color="secondary" maxLines={2}>{card.blocked_reason}</Text>}
        </VStack>
      </ClickableCard>
    </div>
  )
}

export function KanbanBoard({ cards, allCards = cards, agents, onOpen, onMove }: {
  cards: readonly KanbanCard[]
  /** Every card, when `cards` is filtered: parent progress counts parents the filter hides. */
  allCards?: readonly KanbanCard[]
  agents: readonly OAIAgent[]
  onOpen(card: KanbanCard): void
  /** A drop the board allows; the page runs it. */
  onMove(card: KanbanCard, action: DragAction): void
}) {
  const [over, setOver] = useState<KanbanStatus | null>(null)
  const buckets = bucketCards(cards)
  const byId = new Map(allCards.map(c => [c.id, c]))
  const drop = (column: Column, id: string) => {
    setOver(null)
    const card = byId.get(id)
    const action = card && dragAction(card.status, column.status)
    if (card && action) onMove(card, action)
  }
  return (
    <div {...stylex.props(styles.scroller)} data-testid="kanban-board">
      {COLUMNS.map(column => (
        <section
          key={column.status}
          aria-label={column.label}
          onDragOver={event => { event.preventDefault(); setOver(column.status) }}
          onDragLeave={() => setOver(null)}
          onDrop={event => { event.preventDefault(); drop(column, event.dataTransfer.getData('text/plain')) }}
          {...stylex.props(styles.column, over === column.status && styles.over)}
        >
          <VStack gap={2}>
            <HStack gap={2} align="center">
              <Heading level={3}>{column.label}</Heading>
              <Badge label={String(buckets[column.status].length)} variant={column.tone === 'danger' ? 'error' : column.tone} />
            </HStack>
            {buckets[column.status].map(card => <CardView key={card.id} card={card} agents={agents} byId={byId} onOpen={onOpen} />)}
          </VStack>
        </section>
      ))}
    </div>
  )
}
