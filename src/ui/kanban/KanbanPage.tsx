'use client'

/**
 * The Kanban page: the board, a filter by agent, Show archived, Nudge dispatcher and New card. A move that needs a
 * summary, reason or time opens its dialog first; the API stays the authority and a refused move shows its message.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Switch } from '@astryxdesign/core/Switch'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import type { KanbanCard } from '@/api/types'
import type { DragAction } from '@/kanban/columns'
import { useKanban } from '@/kanban/use-kanban'
import { PageTitle, PAGE_PADDING } from '@/ui/shared/PageTitle'
import { CardDrawer } from './CardDrawer'
import { MoveDialog, NewCardDialog } from './CardDialogs'
import { KanbanBoard } from './KanbanBoard'

const ALL = ''

const styles = stylex.create({
  page: { width: '100%', padding: PAGE_PADDING },
})

export function KanbanPage() {
  const board = useKanban()
  const [filter, setFilter] = useState(ALL)
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [pendingMove, setPendingMove] = useState<{ cardId: string; action: DragAction } | null>(null)
  const [nudged, setNudged] = useState(false)

  const cards = board.cards ?? []
  const shown = filter === ALL ? cards : cards.filter(c => c.assignee === filter)
  const open = cards.find(c => c.id === openId) ?? null
  // The card in the dialog is the latest one, so a refresh while typing never sends an old revision.
  const moving = pendingMove === null ? null : (cards.find(c => c.id === pendingMove.cardId) ?? null)

  const move = (card: KanbanCard, action: DragAction) => {
    if (action.needs === undefined) void board.move(card, { status: action.status })
    else setPendingMove({ cardId: card.id, action })
  }

  return (
    <div {...stylex.props(styles.page)}>
    <VStack gap={4}>
      <HStack gap={3} align="center" justify="between" wrap="wrap">
        <PageTitle>Kanban</PageTitle>
        <HStack gap={3} align="center" wrap="wrap">
          <Selector
            label="Agent"
            isLabelHidden
            size="sm"
            variant="secondary"
            value={filter}
            onChange={value => setFilter(value ?? ALL)}
            options={[{ value: ALL, label: 'All agents' }, ...board.agents.map(a => ({ value: a.id, label: a.name ?? a.id }))]}
          />
          <Switch label="Show archived" value={board.showArchived} onChange={board.setShowArchived} size="sm" />
          <Button
            label="Nudge dispatcher"
            size="sm"
            variant="secondary"
            isLoading={nudged}
            onClick={() => { setNudged(true); void board.dispatch().finally(() => setNudged(false)) }}
          />
          <Button label="New card" size="sm" variant="primary" onClick={() => setCreating(true)} />
        </HStack>
      </HStack>

      {board.error !== null && <Banner status="error" title={board.error} />}
      {board.actionError !== null && <Banner status="error" title={board.actionError} endContent={<Button label="Dismiss" size="sm" onClick={board.clearActionError} />} />}

      {board.cards === null && board.error === null
        ? <HStack gap={3}><Skeleton height={160} width={248} index={0} /><Skeleton height={160} width={248} index={1} /><Skeleton height={160} width={248} index={2} /></HStack>
        : <KanbanBoard cards={shown} allCards={cards} agents={board.agents} onOpen={card => setOpenId(card.id)} onMove={move} />}

      <NewCardDialog
        isOpen={creating}
        agents={board.agents}
        onClose={() => setCreating(false)}
        onCreate={input => board.create({ title: input.title, body: input.body, assignee: input.assignee, status: input.status })}
      />
      <MoveDialog
        card={moving}
        move={pendingMove?.action ?? null}
        onClose={() => setPendingMove(null)}
        onSubmit={async extra => {
          if (pendingMove === null || moving === null) return false
          const ok = await board.move(moving, { status: pendingMove.action.status, ...extra })
          if (ok) setPendingMove(null)
          return ok
        }}
      />
      <CardDrawer
        card={open}
        cards={cards}
        agents={board.agents}
        onClose={() => setOpenId(null)}
        onSave={async (card, patch) => { await board.update(card, patch) }}
        onMove={move}
        onComment={async (card, text) => { await board.comment(card, text) }}
        onDelete={async card => { if (await board.remove(card)) setOpenId(null) }}
      />
    </VStack>
    </div>
  )
}
