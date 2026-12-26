'use client'

/**
 * The picture of one turn's subagents, above their cards: open while they work, one row with the count and the time once the
 * turn is over. A turn with fewer than two shows nothing. For any chat; no bot imports.
 */
import { Card } from '@astryxdesign/core/Card'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useMemo, useState } from 'react'
import type { Lane } from '@/agents/branches'
import { usePreviewPanel } from '@/preview/store'
import { BranchPicture, LaneDot, LANES_SHOWN } from '@/ui/shared/BranchPicture'
import type { TrajectoryTurn } from '@/ui/trajectory/build-trajectory'
import { LEAD, turnLanes } from '@/ui/trajectory/lanes'
import { useLanesAxis } from '@/ui/trajectory/use-lanes-axis'
import { formatDuration } from './group-turns'
import { useNow } from './use-now'

const styles = stylex.create({
  card: { paddingBlock: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-2'] },
})

/** Lanes of turns, with the axis and what a click on a bar opens. Used by the chat, and by the Tasks tab for the whole chat. */
export function LanesPicture({ lanes, turns, now, isLive }: { lanes: readonly Lane[]; turns: readonly TrajectoryTurn[]; now: number; isLive: boolean }) {
  const { actions, state } = usePreviewPanel()
  const spans = useMemo(() => turns.map((turn) => ({ start: turn.startedAt, ...(turn.endedAt === undefined ? {} : { end: turn.endedAt }) })), [turns])
  const axis = useLanesAxis(lanes, spans, now)
  if (axis === null) return null
  const openLane = state.active.startsWith('view:sub:') ? state.active.slice('view:sub:'.length) : null
  return (
    <BranchPicture
      lanes={lanes}
      scale={axis.scale}
      marks={axis.marks}
      now={now}
      names="above"
      label="Who works on what"
      isLive={isLive}
      selectedLane={openLane}
      // A helper an agent started inside its own run has no page of its own: its run does.
      onSelect={(_bar, lane) => {
        const run = lane.id.split('/')[0]
        if (run !== LEAD) actions.openView(`sub:${run}`, lanes.find((l) => l.id === run)?.name ?? lane.name)
      }}
    />
  )
}

export function TeamPicture({ turn, agentName, waiting }: { turn: TrajectoryTurn; agentName: string; waiting: ReadonlySet<string> }) {
  const lanes = useMemo(() => turnLanes([turn], { leadName: agentName, waiting }), [turn, agentName, waiting])
  const isLive = turn.endedAt === undefined || lanes.some((lane) => lane.status === 'working' || lane.status === 'needs')
  const now = useNow(isLive)
  const [choice, setChoice] = useState<boolean | null>(null)
  const turns = useMemo(() => [turn], [turn])
  const helpers = lanes.filter((lane) => lane.parentId !== undefined).length
  if (helpers < 2) return null
  const end = Math.max(turn.endedAt ?? now, ...lanes.flatMap((lane) => lane.bars.map((bar) => bar.end ?? now)))
  const failed = lanes.filter((lane) => lane.status === 'failed' && lane.parentId !== undefined).length
  return (
    <Collapsible
      isOpen={choice ?? isLive}
      onOpenChange={setChoice}
      chevronPosition="start"
      data-testid="team-picture"
      trigger={
        <HStack gap={2} vAlign="center">
          <Text type="supporting" weight="medium" hasTabularNumbers>
            {[`${helpers} subagents`, formatDuration(end - turn.startedAt), ...(failed > 0 ? [`${failed} failed`] : [])].join(' · ')}
          </Text>
          <HStack gap={1} vAlign="center">{lanes.slice(0, LANES_SHOWN).map((lane, i) => (lane.parentId === undefined ? null : <LaneDot key={lane.id} index={i} />))}</HStack>
        </HStack>
      }
    >
      <Card padding={0} xstyle={styles.card}><LanesPicture lanes={lanes} turns={turns} now={now} isLive={isLive} /></Card>
    </Collapsible>
  )
}
