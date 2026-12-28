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
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArchiveBoxIcon, ArrowPathIcon, BoltIcon, PlusIcon, XMarkIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import type { KanbanCard, OAIAgent } from '@/api/types'
import { STATUS_LABEL } from '@/kanban/columns'
import { hasLabel, labelsOf, matchesSearch } from '@/kanban/planning'
import { useKanban } from '@/kanban/use-kanban'
import { FilterChips } from '@/ui/shared/FilterChips'
import { PageTitle } from '@/ui/shared/PageTitle'
import { usePageScope } from '@/ui/shared/page-scope'
import { KanbanBoard } from './KanbanBoard'
import { useCardLayer } from './use-card-layer'

const ALL = 'all'
const NONE_HIDDEN: ReadonlySet<string> = new Set()

const CODING = 'coding:'

const styles = stylex.create({
  // Read out by screen readers, never seen.
  announce: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' },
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
  const [search, setSearch] = useState('')
  const [label, setLabel] = useState('')
  const [nudged, setNudged] = useState(false)

  const agents: OAIAgent[] = scope === null ? board.agents : scope.sources.map(s => ({ id: s.id, name: s.label, runs_on: s.runsOn ?? null }) as OAIAgent)
  const inScope = scope === null ? null : new Set(scope.sources.map(s => s.id))
  const every = board.cards ?? []
  const cards = every.filter(c => inScope === null ? c.assignee === null || !hiddenAssignees.has(c.assignee) : c.assignee !== null && inScope.has(c.assignee))
  // Bot mode's board is for bots: coding tools are not offered there.
  const tools = scope === null ? board.tools : []
  const matches = (c: KanbanCard) => filter.startsWith(CODING) ? c.coding?.tool === filter.slice(CODING.length) : c.assignee === filter
  const labels = labelsOf(cards)
  // A label that left the board no longer hides everything.
  const onlyLabel = labels.find(one => one.toLowerCase() === label.toLowerCase())
  const shown = cards.filter(c => (filter === ALL || matches(c)) && (onlyLabel === undefined || hasLabel(c, onlyLabel)) && matchesSearch(c, search))
  const count = (id: string) => cards.filter(c => c.assignee === id && c.status !== 'archived').length
  const toolCount = (id: string) => cards.filter(c => c.coding?.tool === id && c.status !== 'archived').length
  // A signed-in tool, or one a card still names.
  const toolChips = tools.filter(t => t.protocol !== 'acp' && (t.signed_in || toolCount(t.id) > 0)).map(t => ({ id: `${CODING}${t.id}`, label: t.name, count: toolCount(t.id) }))
  const chips = [
    { id: ALL, label: 'All', count: cards.filter(c => c.status !== 'archived').length },
    ...agents.map(a => ({ id: a.id, label: a.name ?? a.id, count: count(a.id) })),
    ...toolChips,
  ]

  // Say, for screen readers, where a card went when the board refreshed it (not on the first load).
  const [announcement, setAnnouncement] = useState('')
  const seen = useRef<Map<string, string> | null>(null)
  useEffect(() => {
    if (board.cards === null) return
    const next = new Map(board.cards.map(c => [c.id, c.status]))
    const before = seen.current
    seen.current = next
    if (before === null) return
    const said = board.cards.filter(c => before.has(c.id) && before.get(c.id) !== c.status).map(c => `${c.title}: ${STATUS_LABEL[c.status]}`)
    if (said.length > 0) setAnnouncement(said.join('. '))
  }, [board.cards])

  const cardLayer = useCardLayer({ board, cards, agents, tools, isAssigneeRequired: scope !== null })

  return (
    <div {...stylex.props(styles.page)}>
      <HStack gap={3} align="center" justify="between" wrap="wrap">
        <PageTitle>Kanban</PageTitle>
        <HStack gap={2} align="center" wrap="wrap">
          <TextInput label="Search cards" isLabelHidden placeholder="Search cards" type="search" startIcon="search" hasClear value={search} onChange={setSearch} width={200} />
          {labels.length > 0 && (
            <Selector
              label="Label"
              isLabelHidden
              value={onlyLabel ?? ''}
              onChange={next => setLabel(next ?? '')}
              options={[{ value: '', label: 'All labels' }, ...labels.map(one => ({ value: one, label: one }))]}
            />
          )}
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
          <Button label="New card" variant="primary" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => cardLayer.create()} />
        </HStack>
      </HStack>

      <FilterChips label="Filter by assignee" chips={chips} value={filter} onChange={setFilter} />
      {shown.length === 0 && cards.length > 0 && (search.trim() !== '' || onlyLabel !== undefined) && <Text color="secondary" role="status">No cards match</Text>}
      <Divider />

      <Text role="status" aria-live="polite" xstyle={styles.announce}>{announcement}</Text>
      {board.error !== null && <Banner status="error" title={board.error} />}
      {board.actionError !== null && <Banner status="error" title={board.actionError} endContent={<IconButton variant="ghost" label="Dismiss" tooltip="Dismiss" icon={<Icon icon={XMarkIcon} size="sm" />} size="sm" onClick={board.clearActionError} />} />}

      {board.cards === null && board.error === null
        ? <HStack gap={3}><Skeleton height={320} width={248} index={0} /><Skeleton height={320} width={248} index={1} /><Skeleton height={320} width={248} index={2} /></HStack>
        : <KanbanBoard cards={shown} allCards={every} agents={agents} tools={tools} sandboxes={board.sandboxes} showArchived={board.showArchived} onOpen={card => cardLayer.open(card.id)} onMove={cardLayer.move} />}

      {cardLayer.layer}
    </div>
  )
}
