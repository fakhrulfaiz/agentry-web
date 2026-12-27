'use client'

/** What happened, as plain sentences: who (in the colour of its lane), what, and when it was since the message. New lines open their own room. */
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Spinner } from '@astryxdesign/core/Spinner'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, durationVars, easeVars, fontWeightVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useMemo } from 'react'
import type { Lane } from '@/agents/branches'
import { StepIcon } from '@/ui/shared/step-icon'
import { LaneDot } from '@/ui/shared/BranchPicture'
import type { TrajectoryTurn } from './build-trajectory'
import { storyOf, type StoryLine } from './story'

const STILL = '@media (prefers-reduced-motion: reduce)'
const open = stylex.keyframes({ from: { gridTemplateRows: '0fr', opacity: 0 }, to: { gridTemplateRows: '1fr', opacity: 1 } })

const styles = stylex.create({
  list: { listStyle: 'none', margin: 0, padding: 0 },
  row: { display: 'grid', gridTemplateRows: '1fr', borderBlockEndWidth: 1, borderBlockEndStyle: 'solid', borderBlockEndColor: colorVars['--color-border'] },
  arrives: { animationName: { default: open, [STILL]: 'none' }, animationDuration: durationVars['--duration-medium-min'], animationTimingFunction: easeVars['--ease-entrance'] },
  line: {
    display: 'flex', alignItems: 'baseline', gap: 8, inlineSize: '100%', minBlockSize: 0, overflow: 'hidden', margin: 0, paddingBlock: 8, paddingInline: 8, borderWidth: 0, textAlign: 'start',
    fontFamily: 'inherit', fontSize: 14, lineHeight: 1.45, color: colorVars['--color-text-secondary'], cursor: 'pointer',
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-overlay-hover'] },
    outlineColor: colorVars['--color-accent'], outlineStyle: { default: 'none', ':focus-visible': 'solid' }, outlineWidth: 2, outlineOffset: -2,
  },
  picked: { backgroundColor: colorVars['--color-accent-muted'] },
  words: { flexGrow: 1, minInlineSize: 0, overflowWrap: 'anywhere' },
  who: { fontWeight: fontWeightVars['--font-weight-semibold'], color: colorVars['--color-text-primary'] },
  chip: { paddingInline: 6, borderRadius: radiusVars['--radius-inner'], backgroundColor: `color-mix(in srgb, ${colorVars['--color-text-primary']} 7%, transparent)`, color: colorVars['--color-text-primary'], display: 'inline-block', maxInlineSize: 'min(100%, 52ch)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'bottom' },
  icon: { display: 'inline-flex', verticalAlign: '-2px', marginInlineEnd: 5, color: colorVars['--color-text-secondary'] },
  quote: { color: colorVars['--color-text-primary'] },
  failed: { color: colorVars['--color-text-error'] },
  time: { flexShrink: 0, fontSize: 12, fontVariantNumeric: 'tabular-nums' },
  mark: { alignSelf: 'center', display: 'flex', flexShrink: 0, inlineSize: 14, justifyContent: 'center' },
})

/** `0:07`, `1:12`, `1:02:05` since the turn began. */
export function sinceStart(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const two = (n: number) => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

function Line({ line, start, name, index, isNew, isPicked, onSelect }: { line: StoryLine; start: number; name: string; index: number | null; isNew: boolean; isPicked: boolean; onSelect(): void }) {
  return (
    <li {...stylex.props(styles.row, isNew && styles.arrives)}>
      <button type="button" aria-pressed={isPicked} data-testid="story-line" data-state={line.state} onClick={onSelect} {...stylex.props(styles.line, isPicked && styles.picked)}>
        <span {...stylex.props(styles.mark)}>{line.state === 'running' ? <Spinner size="sm" aria-label="Running" /> : index === null ? null : <LaneDot index={index} />}</span>
        <span {...stylex.props(styles.words)}>
          <span {...stylex.props(styles.who)}>{name}</span>{' '}
          <span {...stylex.props(line.state === 'failed' && styles.failed)}>{line.what}</span>
          {line.chip !== undefined && line.chip !== '' && <> <span {...stylex.props(styles.chip)}>{line.icon !== undefined && <span {...stylex.props(styles.icon)}><StepIcon kind={line.icon} /></span>}{line.chip}</span></>}
          {line.quote !== undefined && line.quote !== '' && <> <span {...stylex.props(styles.quote)}>“{line.quote}”</span></>}
        </span>
        {line.at !== undefined && <span {...stylex.props(styles.time)}>{sinceStart(line.at - start)}</span>}
      </button>
    </li>
  )
}

export function Story({ turns, lanes, visible, selectedId, isLive, onSelect }: {
  turns: readonly TrajectoryTurn[]
  /** Gives names and colours. */
  lanes: readonly Lane[]
  /** Records to show; `null` shows all. */
  visible: ReadonlySet<string> | null
  selectedId: string | null
  isLive: boolean
  onSelect(id: string): void
}) {
  const laneOf = useMemo(() => new Map(lanes.map((lane, index) => [lane.id, { name: lane.name, index }])), [lanes])
  const parts = turns.map((turn) => ({ turn, lines: storyOf(turn).filter((line) => visible === null || line.ids.some((id) => visible.has(id))) })).filter((part) => part.lines.length > 0)
  if (parts.length === 0) return <EmptyState title={visible === null ? 'Nothing yet' : 'Nothing found'} headingLevel={2} />
  return (
    <VStack gap={4} data-testid="trajectory-story">
      {parts.map(({ turn, lines }) => (
        <ol key={turn.id} aria-label={`Turn ${turn.index}`} {...stylex.props(styles.list)}>
          {lines.map((line) => (
            <Line
              key={line.id}
              line={line}
              start={turn.startedAt}
              name={line.who === 'you' ? 'You' : (laneOf.get(line.who)?.name ?? 'Subagent')}
              index={line.who === 'you' ? null : (laneOf.get(line.who)?.index ?? 5)}
              isNew={isLive && turn.endedAt === undefined}
              isPicked={selectedId !== null && line.ids.includes(selectedId)}
              onSelect={() => { onSelect(line.id) }}
            />
          ))}
        </ol>
      ))}
    </VStack>
  )
}
