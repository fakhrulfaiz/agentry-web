'use client'

/** The state of a step in a run: how long it took (counting while it runs) and a mark. On the canvas and in the Runs panel. */
import { CheckCircleIcon, ExclamationCircleIcon, StopCircleIcon, XCircleIcon } from '@heroicons/react/16/solid'
import { HStack } from '@astryxdesign/core/HStack'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import type { WorkflowStep } from '@/api/types'
import { useNow } from '@/ui/chat/use-now'
import { STATUS } from '@/ui/workflows/node-look'

const styles = stylex.create({
  mark: { display: 'inline-flex', flexShrink: 0 },
  done: { color: colorVars['--color-text-success'] },
  failed: { color: colorVars['--color-text-error'] },
  approval: { color: colorVars['--color-text-warning'] },
  stopped: { color: colorVars['--color-icon-secondary'] },
})
/** Steps are timed in whole seconds; one that took less says nothing. */
const tookTime = (seconds: number): string | null => (seconds < 1 ? null : seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} m ${seconds % 60} s`)

const MARKS = { done: CheckCircleIcon, failed: XCircleIcon, approval: ExclamationCircleIcon, stopped: StopCircleIcon } as const

export function StepState({ step, hasTime = true }: { step: Pick<WorkflowStep, 'status' | 'started_at' | 'ended_at'>; hasTime?: boolean }) {
  const isGoing = step.status === 'running'
  const now = useNow(isGoing)
  const { words, variant } = STATUS[step.status]
  const end = step.ended_at ?? (isGoing ? now : null)
  const time = hasTime && step.started_at !== null && end !== null ? tookTime(end - step.started_at) : null
  if (step.status === 'skipped') return <Text type="supporting" color="secondary">{words}</Text>
  const Mark = step.status === 'running' ? null : MARKS[step.status]
  return (
    <HStack gap={1.5} vAlign="center">
      {time !== null && <Text type="supporting" color="secondary" hasTabularNumbers>{time}</Text>}
      {Mark === null
        ? <StatusDot variant={variant} label={words} tooltip={words} isPulsing={isGoing} />
        : <span role="img" aria-label={words} title={words} {...stylex.props(styles.mark, styles[step.status as keyof typeof MARKS])}><Mark aria-hidden width={16} height={16} /></span>}
    </HStack>
  )
}
