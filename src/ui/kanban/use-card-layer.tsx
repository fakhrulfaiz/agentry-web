'use client'

/**
 * A board's card dialogs in one place: the drawer, the New card form and the form a move needs, wired to a
 * `useKanban()` board. The Kanban page and the Office both use it, so a card opens the same way everywhere.
 */
import { useState, type ReactNode } from 'react'
import type { KanbanCard, OAIAgent } from '@/api/types'
import type { CodingTool } from '@/coding/tools'
import type { DragAction } from '@/kanban/columns'
import { labelsOf } from '@/kanban/planning'
import type { KanbanState } from '@/kanban/use-kanban'
import { CardDrawer } from './CardDrawer'
import { MoveDialog, NewCardDialog } from './CardDialogs'

const NO_TOOLS: readonly CodingTool[] = []

export interface CardLayer {
  open(cardId: string): void
  /** Opens the New card form, with `assignee` chosen when given. */
  create(assignee?: string): void
  /** A plain move runs at once; one that needs a summary, reason or time opens its form. */
  move(card: KanbanCard, action: DragAction): void
  /** Render this once, anywhere. */
  layer: ReactNode
}

export function useCardLayer({ board, cards, agents, tools = NO_TOOLS, isAssigneeRequired }: {
  board: KanbanState
  /** The cards this view shows; a card opens only while it is among them. */
  cards: readonly KanbanCard[]
  agents: readonly OAIAgent[]
  tools?: readonly CodingTool[]
  isAssigneeRequired: boolean
}): CardLayer {
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState<{ assignee: string } | null>(null)
  const [pendingMove, setPendingMove] = useState<{ cardId: string; action: DragAction } | null>(null)

  const open = cards.find(c => c.id === openId) ?? null
  // The card in the dialog is the latest one, so a refresh while typing never sends an old revision.
  const moving = pendingMove === null ? null : (cards.find(c => c.id === pendingMove.cardId) ?? null)

  const move = (card: KanbanCard, action: DragAction) => {
    if (action.needs === undefined) void board.move(card, { status: action.status })
    else setPendingMove({ cardId: card.id, action })
  }

  const layer = (
    <>
      <NewCardDialog
        knownLabels={labelsOf(cards)}
        isOpen={creating !== null}
        assignee={creating?.assignee}
        agents={agents}
        tools={tools}
        sandboxes={board.sandboxes}
        isAssigneeRequired={isAssigneeRequired}
        onClose={() => setCreating(null)}
        onCreate={input => board.create({ title: input.title, body: input.body, assignee: input.assignee, ...(input.coding === null ? {} : { coding: input.coding }), ...(input.labels.length === 0 ? {} : { labels: input.labels }), ...(input.due_on === null ? {} : { due_on: input.due_on }), status: input.status })}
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
        tools={tools}
        sandboxes={board.sandboxes}
        problem={board.actionError}
        onDismissProblem={board.clearActionError}
        onClose={() => setOpenId(null)}
        onSave={async (card, { coding, ...patch }) => {
          // An older API never sees the field unless a card is given to a tool or taken back from one.
          await board.update(card, { ...patch, ...(coding !== null || card.coding != null ? { coding } : {}) })
        }}
        onMove={move}
        onComment={async (card, text) => { await board.comment(card, text) }}
        onSendBack={(card, text) => board.sendBack(card, text)}
        onDelete={async card => { if (await board.remove(card)) setOpenId(null) }}
      />
    </>
  )

  return { open: setOpenId, create: (assignee = '') => setCreating({ assignee }), move, layer }
}
