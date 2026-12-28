'use client'

/**
 * The board: one full-height lane per status, cards you can click (opens the drawer) or drag to another lane.
 * A card under the pointer or focus shows its moves as icons. Dropping or clicking a move hands it to the page,
 * which asks for any summary, reason or time first.
 */
import { Avatar } from '@astryxdesign/core/Avatar'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { ClickableCard } from '@astryxdesign/core/ClickableCard'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArchiveBoxIcon, ArrowUturnLeftIcon, CheckIcon, NoSymbolIcon, PlayIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import type { KanbanCard, KanbanStatus, OAIAgent, SandboxEnvironment } from '@/api/types'
import { codingLogo, type CodingTool } from '@/coding/tools'
import { codingFace, sandboxName, toolName } from '@/kanban/coding'
import { COLUMNS, bucketCards, dragAction, nextActions, type Column, type DragAction } from '@/kanban/columns'
import { dueWords, labelColor } from '@/kanban/planning'
import { ago } from '@/ui/sandboxes/overview'
import { useSectionHref } from '@/ui/shell/section-href'
import { AppLogo } from '@/ui/shared/AppLogo'

const styles = stylex.create({
  // Lanes share the width and fill the height; the board scrolls sideways when they do not fit.
  board: {
    display: 'grid',
    gridAutoFlow: 'column',
    gridAutoColumns: 'minmax(232px, 1fr)',
    gap: spacingVars['--spacing-3'],
    flexGrow: 1,
    minHeight: '24rem',
    overflowX: 'auto',
    overflowY: 'hidden',
    paddingBottom: spacingVars['--spacing-2'],
  },
  lane: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    overflow: 'hidden',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-muted'],
  },
  over: { borderColor: colorVars['--color-accent'] },
  head: {
    paddingBlock: spacingVars['--spacing-3'],
    paddingInline: spacingVars['--spacing-3'],
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: colorVars['--color-border'],
  },
  title: { textTransform: 'uppercase', letterSpacing: '0.04em', flexGrow: 1 },
  body: { flexGrow: 1, minHeight: 0, overflowY: 'auto', padding: spacingVars['--spacing-2'] },
  empty: { textAlign: 'center', paddingBlock: spacingVars['--spacing-4'] },
  card: { position: 'relative', cursor: 'grab', flexShrink: 0 },
  actions: {
    position: 'absolute',
    insetInlineEnd: spacingVars['--spacing-2'],
    bottom: spacingVars['--spacing-2'],
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-background-card'],
    opacity: { default: 0, ':focus-within': 1, '@media (hover: none)': 1 },
  },
  shown: { opacity: 1 },
})

/** `done/total` of a card's parents that are finished, or `null` without parents. A parent not in `byId` is a hidden archived one. */
export function parentProgress(card: KanbanCard, byId: ReadonlyMap<string, KanbanCard>): string | null {
  if (card.parents.length === 0) return null
  const done = card.parents.filter(id => { const s = byId.get(id)?.status; return s === undefined || s === 'done' || s === 'archived' }).length
  return `${String(done)}/${String(card.parents.length)} parents`
}

const MOVE: Partial<Record<KanbanStatus, { label: string; icon: typeof PlayIcon }>> = {
  ready: { label: 'Ready', icon: PlayIcon },
  todo: { label: 'To do', icon: ArrowUturnLeftIcon },
  done: { label: 'Done', icon: CheckIcon },
  blocked: { label: 'Block', icon: NoSymbolIcon },
  archived: { label: 'Archive', icon: ArchiveBoxIcon },
}

const DOT = { neutral: 'neutral', info: 'accent', success: 'success', warning: 'warning', danger: 'error' } as const

const NO_TOOLS: readonly CodingTool[] = []
const NO_SANDBOXES: readonly SandboxEnvironment[] = []

function CardView({ card, agents, tools, sandboxes, byId, onOpen, onMove }: {
  card: KanbanCard
  agents: readonly OAIAgent[]
  tools: readonly CodingTool[]
  sandboxes: readonly SandboxEnvironment[]
  byId: ReadonlyMap<string, KanbanCard>
  onOpen(card: KanbanCard): void
  onMove(card: KanbanCard, action: DragAction): void
}) {
  const [hover, setHover] = useState(false)
  const section = useSectionHref()
  const agent = card.assignee === null ? null : (agents.find(a => a.id === card.assignee)?.name ?? card.assignee)
  const progress = parentProgress(card, byId)
  const coding = card.coding ?? null
  const face = coding === null ? null : codingFace(card)
  const due = dueWords(card)
  const labels = card.labels ?? []
  return (
    <div
      draggable
      onDragStart={event => { event.dataTransfer.setData('text/plain', card.id); event.dataTransfer.effectAllowed = 'move' }}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      {...stylex.props(styles.card)}
    >
      <ClickableCard label={card.title} onClick={() => onOpen(card)} padding={3} width="100%">
        <VStack gap={2}>
          <Text weight="medium" maxLines={3}>{card.title}</Text>
          {card.needs_you === true && (
            <HStack gap={2} align="center" justify="between">
              <Token label="Needs you" color="orange" size="sm" />
              <Button label="Answer" size="sm" variant="primary" href={section(`/c/${card.runs.at(-1)?.session_id ?? ''}`)} />
            </HStack>
          )}
          {card.waiting_for != null && <Text type="supporting" color="secondary" maxLines={2}>Waiting for {card.waiting_for}</Text>}
          {card.status === 'blocked' && card.blocked_reason !== null && <Text type="supporting" color="secondary" maxLines={2}>{card.blocked_reason}</Text>}
          {labels.length > 0 && <HStack gap={1} wrap="wrap">{labels.map(label => <Token key={label} label={label} color={labelColor(label)} size="sm" />)}</HStack>}
          {(progress !== null || card.priority > 0 || due !== null) && (
            <HStack gap={2} wrap="wrap" align="center">
              {card.priority > 0 && <Badge label={`P${String(card.priority)}`} variant="neutral" />}
              {due !== null && (due.isLate ? <Token label={due.text} color="red" size="sm" /> : <Text type="supporting" color="secondary">{due.text}</Text>)}
              {progress !== null && <Text type="supporting" color="secondary">{progress}</Text>}
            </HStack>
          )}
          {coding !== null ? (
            <VStack gap={1}>
              <HStack gap={2} align="center">
                <AppLogo slug={codingLogo(coding.tool)} name={toolName(tools, coding.tool)} size={16} />
                <Text type="supporting" color="secondary" maxLines={1}>{toolName(tools, coding.tool)} · {sandboxName(sandboxes, coding.environment_id)}</Text>
              </HStack>
              {face !== null && <Text type="supporting" color="secondary" hasTabularNumbers>{card.status === 'running' ? `Running ${face}` : face}</Text>}
            </VStack>
          ) : (
            <HStack gap={2} align="center" justify="between">
              <HStack gap={2} align="center">
                <Avatar name={agent ?? '?'} size="xsm" tooltip={false} />
                <Text type="supporting" color="secondary" maxLines={1}>{agent ?? 'Unassigned'}</Text>
              </HStack>
              <Text type="supporting" color="secondary">{ago(card.created_at)}</Text>
            </HStack>
          )}
        </VStack>
      </ClickableCard>
      <HStack gap={0.5} xstyle={[styles.actions, hover && styles.shown]}>
        {nextActions(card).map(status => {
          const action = dragAction(card.status, status)
          const move = MOVE[status]
          return action && move && <IconButton key={status} label={`${move.label}: ${card.title}`} tooltip={move.label} icon={<Icon icon={move.icon} size="sm" />} size="sm" variant="ghost" onClick={() => onMove(card, action)} />
        })}
      </HStack>
    </div>
  )
}

export function KanbanBoard({ cards, allCards = cards, agents, tools = NO_TOOLS, sandboxes = NO_SANDBOXES, showArchived = false, onOpen, onMove }: {
  cards: readonly KanbanCard[]
  /** Every card, when `cards` is filtered: parent progress counts parents the filter hides. */
  allCards?: readonly KanbanCard[]
  agents: readonly OAIAgent[]
  /** For the names on coding cards; an id shows where the list lacks it. */
  tools?: readonly CodingTool[]
  sandboxes?: readonly SandboxEnvironment[]
  /** Adds an Archived lane at the end. */
  showArchived?: boolean
  onOpen(card: KanbanCard): void
  /** A move the board allows; the page runs it. */
  onMove(card: KanbanCard, action: DragAction): void
}) {
  const [over, setOver] = useState<KanbanStatus | null>(null)
  const buckets = bucketCards(cards)
  const byId = new Map(allCards.map(c => [c.id, c]))
  const lanes: { status: KanbanStatus; label: string; tone: Column['tone']; cards: KanbanCard[] }[] = COLUMNS.map(c => ({ ...c, cards: buckets[c.status] }))
  if (showArchived) lanes.push({ status: 'archived', label: 'Archived', tone: 'neutral', cards: cards.filter(c => c.status === 'archived') })
  const drop = (to: KanbanStatus, id: string) => {
    setOver(null)
    const card = byId.get(id)
    const action = card && dragAction(card.status, to)
    if (card && action) onMove(card, action)
  }
  return (
    <div {...stylex.props(styles.board)} data-testid="kanban-board">
      {lanes.map(lane => (
        <section
          key={lane.status}
          aria-label={lane.label}
          onDragOver={event => { event.preventDefault(); setOver(lane.status) }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null) }}
          onDrop={event => { event.preventDefault(); drop(lane.status, event.dataTransfer.getData('text/plain')) }}
          {...stylex.props(styles.lane, over === lane.status && styles.over)}
        >
          <HStack gap={2} align="center" xstyle={styles.head}>
            <StatusDot variant={DOT[lane.tone]} label={lane.label} />
            <Text type="supporting" weight="semibold" color="secondary" xstyle={styles.title}>{lane.label}</Text>
            <Badge label={String(lane.cards.length)} variant="neutral" />
          </HStack>
          <VStack gap={2} xstyle={styles.body}>
            {lane.cards.length === 0 && <Text type="supporting" color="secondary" xstyle={styles.empty}>—</Text>}
            {lane.cards.map(card => <CardView key={card.id} card={card} agents={agents} tools={tools} sandboxes={sandboxes} byId={byId} onOpen={onOpen} onMove={onMove} />)}
          </VStack>
        </section>
      ))}
    </div>
  )
}
