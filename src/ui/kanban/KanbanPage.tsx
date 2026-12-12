'use client'

/**
 * The Kanban page: header actions, a chip per agent, then the board. A move that needs a summary, reason or time
 * opens its dialog first; the API stays the authority and a refused move shows its message. Inside a page scope
 * the board holds only the scope's sources' cards and assigns only to them.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Divider } from '@astryxdesign/core/Divider'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArchiveBoxIcon, ArrowPathIcon, BoltIcon, PlusIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import type { KanbanCard, OAIAgent } from '@/api/types'
import type { DragAction } from '@/kanban/columns'
import { useKanban } from '@/kanban/use-kanban'
import { FilterChips } from '@/ui/shared/FilterChips'
import { PageTitle } from '@/ui/shared/PageTitle'
import { usePageScope } from '@/ui/shared/page-scope'
import { CardDrawer } from './CardDrawer'
import { MoveDialog, NewCardDialog } from './CardDialogs'
import { KanbanBoard } from './KanbanBoard'

const ALL = 'all'
const NONE_HIDDEN: ReadonlySet<string> = new Set()

const styles = stylex.create({
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: spacingVars['--spacing-3'],
    width: '100%',
    height: '100%',
    paddingTop: spacingVars['--spacing-6'],
    paddingInline: spacingVars['--spacing-6'],
    paddingBottom: spacingVars['--spacing-3'],
  },
})

export function KanbanPage({ hiddenAssignees = NONE_HIDDEN }: {
  /** Assignees whose cards belong to another board. */
  hiddenAssignees?: ReadonlySet<string>
}) {
  const board = useKanban()
  const scope = usePageScope()
  const [filter, setFilter] = useState<string>(ALL)
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [pendingMove, setPendingMove] = useState<{ cardId: string; action: DragAction } | null>(null)
  const [nudged, setNudged] = useState(false)

  const agents: OAIAgent[] = scope === null ? board.agents : scope.sources.map(s => ({ id: s.id, name: s.label }) as OAIAgent)
  const inScope = scope === null ? null : new Set(scope.sources.map(s => s.id))
  const every = board.cards ?? []
  const cards = every.filter(c => inScope === null ? c.assignee === null || !hiddenAssignees.has(c.assignee) : c.assignee !== null && inScope.has(c.assignee))
  const shown = filter === ALL ? cards : cards.filter(c => c.assignee === filter)
  const open = cards.find(c => c.id === openId) ?? null
  // The card in the dialog is the latest one, so a refresh while typing never sends an old revision.
  const moving = pendingMove === null ? null : (cards.find(c => c.id === pendingMove.cardId) ?? null)
  const count = (id: string) => cards.filter(c => c.assignee === id && c.status !== 'archived').length
  const chips = [
    { id: ALL, label: 'All', count: cards.filter(c => c.status !== 'archived').length },
    ...agents.map(a => ({ id: a.id, label: a.name ?? a.id, count: count(a.id) })),
  ]

  const move = (card: KanbanCard, action: DragAction) => {
    if (action.needs === undefined) void board.move(card, { status: action.status })
    else setPendingMove({ cardId: card.id, action })
  }

  return (
    <div {...stylex.props(styles.page)}>
      <HStack gap={3} align="center" justify="between" wrap="wrap">
        <PageTitle>Kanban</PageTitle>
        <HStack gap={2} align="center" wrap="wrap">
          <IconButton label="Refresh" tooltip="Refresh" variant="ghost" icon={<Icon icon={ArrowPathIcon} size="sm" />} onClick={() => void board.reload()} />
          <IconButton
            label={board.showArchived ? 'Hide archived' : 'Show archived'}
            tooltip={board.showArchived ? 'Hide archived' : 'Show archived'}
            aria-pressed={board.showArchived}
            variant={board.showArchived ? 'secondary' : 'ghost'}
            icon={<Icon icon={ArchiveBoxIcon} size="sm" />}
            onClick={() => board.setShowArchived(!board.showArchived)}
          />
          <Button
            label="Dispatch"
            variant="secondary"
            icon={<Icon icon={BoltIcon} size="sm" />}
            tooltip="Start ready cards now"
            isLoading={nudged}
            onClick={() => { setNudged(true); void board.dispatch().finally(() => setNudged(false)) }}
          />
          <Button label="New card" variant="primary" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => setCreating(true)} />
        </HStack>
      </HStack>

      <FilterChips label="Filter by agent" chips={chips} value={filter} onChange={setFilter} />
      <Divider />

      {board.error !== null && <Banner status="error" title={board.error} />}
      {board.actionError !== null && <Banner status="error" title={board.actionError} endContent={<Button label="Dismiss" size="sm" onClick={board.clearActionError} />} />}

      {board.cards === null && board.error === null
        ? <HStack gap={3}><Skeleton height={320} width={248} index={0} /><Skeleton height={320} width={248} index={1} /><Skeleton height={320} width={248} index={2} /></HStack>
        : <KanbanBoard cards={shown} allCards={every} agents={agents} showArchived={board.showArchived} onOpen={card => setOpenId(card.id)} onMove={move} />}

      <NewCardDialog
        isOpen={creating}
        agents={agents}
        isAssigneeRequired={scope !== null}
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
        agents={agents}
        onClose={() => setOpenId(null)}
        onSave={async (card, patch) => { await board.update(card, patch) }}
        onMove={move}
        onComment={async (card, text) => { await board.comment(card, text) }}
        onDelete={async card => { if (await board.remove(card)) setOpenId(null) }}
      />
    </div>
  )
}
