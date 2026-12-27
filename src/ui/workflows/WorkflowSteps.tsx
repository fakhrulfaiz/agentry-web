'use client'

/** The workflow from top to bottom, for a small screen: the same steps as on the canvas, one below the other. A tap opens a step. */
import { Card } from '@astryxdesign/core/Card'
import { Text } from '@astryxdesign/core/Text'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useMemo, useRef } from 'react'
import type { OAIAgent, WorkflowGraph, WorkflowRun, WorkflowStep } from '@/api/types'
import { canvasRun } from '@/workflows/canvas-run'
import { NODE_LABEL } from '@/workflows/graph'
import { stepGroups } from '@/workflows/step-list'
import { summary } from '@/ui/workflows/node-look'
import { usePrefersReducedMotion } from '@/ui/chat/use-reduced-motion'
import { cardStyles, StepFace } from '@/ui/workflows/WorkflowNodeCard'

const styles = stylex.create({
  list: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', blockSize: '100%', overflowY: 'auto', paddingInline: 16, paddingBlockStart: 8, paddingBlockEnd: 88, maxInlineSize: 640, marginInline: 'auto', boxSizing: 'border-box' },
  line: { alignSelf: 'center', inlineSize: 2, blockSize: 18, flexShrink: 0, backgroundColor: colorVars['--color-border-emphasized'] },
  passed: { backgroundColor: colorVars['--color-accent'] },
  group: { display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 },
  // Steps of one group stand beside a rail: they do not wait for each other.
  together: { borderInlineStartWidth: 2, borderInlineStartStyle: 'solid', borderInlineStartColor: colorVars['--color-border-emphasized'], paddingInlineStart: 10 },
  step: { position: 'relative' },
  open: { position: 'absolute', inset: 0, margin: 0, padding: 0, borderWidth: 0, borderRadius: 'inherit', backgroundColor: 'transparent', cursor: 'pointer', outlineColor: colorVars['--color-accent'], outlineStyle: { default: 'none', ':focus-visible': 'solid' }, outlineWidth: 2, outlineOffset: -2 },
})

export function WorkflowSteps({ graph, agents, steps, run, focus, onOpen, onDecide }: {
  graph: WorkflowGraph
  agents: readonly OAIAgent[]
  steps: ReadonlyMap<string, WorkflowStep>
  /** The run being looked at, or null while editing. */
  run: WorkflowRun | null
  /** Scrolls to this step; a new object does it again. */
  focus: { nodeId: string } | null
  onOpen(nodeId: string): void
  onDecide(step: WorkflowStep, approved: boolean): void
}) {
  const groups = useMemo(() => stepGroups(graph), [graph])
  const shown = useMemo(() => (run === null ? null : canvasRun(graph, run, steps)), [graph, run, steps])
  const root = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (focus !== null) root.current?.querySelector(`[data-step="${CSS.escape(focus.nodeId)}"]`)?.scrollIntoView({ block: 'center' })
  }, [focus])
  // Follows the run: the step that began last, or the one that needs the person, comes into view.
  const active = run === null ? undefined : [...steps.values()].filter((step) => step.status === 'running' || step.status === 'approval' || step.status === 'failed').sort((a, b) => (a.started_at ?? 0) - (b.started_at ?? 0)).at(-1)?.node_id
  const isStill = usePrefersReducedMotion()
  useEffect(() => {
    if (active !== undefined) root.current?.querySelector(`[data-step="${CSS.escape(active)}"]`)?.scrollIntoView({ block: 'center', behavior: isStill ? 'auto' : 'smooth' })
  }, [active, isStill])
  const isReached = (id: string) => shown !== null && steps.has(id) && !shown.unused.has(id)
  return (
    <div ref={root} role="list" aria-label="Steps" {...stylex.props(styles.list)}>
      {groups.map((group, index) => (
        <div key={group[0]!.node.id} {...stylex.props(styles.group)}>
          {index > 0 && <div aria-hidden {...stylex.props(styles.line, group.some(({ node }) => isReached(node.id)) && styles.passed)} />}
          <div {...stylex.props(styles.group, group.length > 1 && styles.together)}>
            {group.map(({ node, after }) => {
              const step = steps.get(node.id)
              const status = shown === null ? undefined : step?.status
              const isUnused = shown?.unused.has(node.id) === true
              return (
                <div key={node.id} role="listitem" data-step={node.id} data-step-status={status} {...stylex.props(styles.step, cardStyles.whole, isUnused && cardStyles.unused)}>
                  {after !== undefined && <Text type="supporting" color="secondary" display="block">{after}</Text>}
                  <Card padding={3} xstyle={[styles.step, cardStyles.card, status === 'running' && cardStyles.running, status === 'approval' && cardStyles.approval, status === 'failed' && cardStyles.failed]}>
                    <button type="button" aria-label={`Open ${String(node.fields.stepName ?? '') || NODE_LABEL[node.kind]}`} onClick={() => { onOpen(node.id) }} {...stylex.props(styles.open)} />
                    <StepFace node={node} line={summary(node, agents)} step={step} isWatched={shown !== null} isUnused={isUnused} onDecide={onDecide} />
                  </Card>
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
