'use client'

/** One step on the canvas: what it is, its name, a line of what it does, its run state and its ports. */
import { Card } from '@astryxdesign/core/Card'
import { IconButton } from '@astryxdesign/core/IconButton'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { DocumentDuplicateIcon, TrashIcon } from '@heroicons/react/24/outline'
import { Button } from '@astryxdesign/core/Button'
import { colorVars, durationVars, easeVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { createContext, useContext, useEffect, useState, type MouseEvent } from 'react'
import type { WorkflowNode, WorkflowStep } from '@/api/types'
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@/ui/workflows/canvas/react'
import { isAnnotation, NODE_LABEL, takesInput, ways, wayTitle } from '@/workflows/graph'
import { IconTile } from '@/ui/shared/IconTile'
import { NODE_HUE, NODE_ICON } from '@/ui/workflows/node-look'
import { StepState } from '@/ui/workflows/StepState'

export type StepNode = Node<{ node: WorkflowNode; line: string; step?: WorkflowStep; /** The run is being looked at, so the card shows it. */ isWatched?: boolean; /** The run left this step out. */ isUnused?: boolean }, 'step'>

export const NODE_WIDTH = 220

export const CardActions = createContext<{ duplicate(id: string): void; remove(id: string): void; decide(step: WorkflowStep, approved: boolean): void }>({ duplicate: () => {}, remove: () => {}, decide: () => {} })

const STILL = '@media (prefers-reduced-motion: reduce)'
const edge = (color: string) => `0 0 0 3px color-mix(in srgb, ${color} 22%, transparent)`
const breathe = stylex.keyframes({ '0%, 100%': { boxShadow: edge(colorVars['--color-accent']) }, '50%': { boxShadow: '0 0 0 3px transparent' } })

/** How a step looks by its state, on the canvas and in the list. */
export const cardStyles = stylex.create({
  whole: { transitionProperty: 'opacity', transitionDuration: { default: durationVars['--duration-medium-min'], [STILL]: '0s' }, transitionTimingFunction: easeVars['--ease-move'] },
  unused: { opacity: 0.45 },
  card: { transitionProperty: 'border-color, box-shadow', transitionDuration: { default: durationVars['--duration-medium-min'], [STILL]: '0s' } },
  running: { borderColor: colorVars['--color-accent'], boxShadow: edge(colorVars['--color-accent']), animationName: { default: breathe, [STILL]: 'none' }, animationDuration: '2s', animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
  approval: { borderColor: colorVars['--color-text-warning'], boxShadow: edge(colorVars['--color-text-warning']) },
  failed: { borderColor: colorVars['--color-text-error'] },
})

const styles = stylex.create({
  // Over the button of a card in the list, which covers it whole.
  above: { position: 'relative', zIndex: 1 },
  // Sits on the card's top edge, inside the node, so pointing at a button keeps it shown.
  actions: { position: 'absolute', insetBlockStart: -30, insetInlineEnd: 0, paddingBlockEnd: 4, opacity: 0, pointerEvents: 'none' },
  shown: { opacity: 1, pointerEvents: 'auto' },
})

/** What a step's card says: its kind as a coloured tile, name, time and mark, a line of what it does, and Approve when it needs you. */
export function StepFace({ node, line, step, isWatched, isUnused, onDecide }: {
  node: WorkflowNode
  line: string
  step: WorkflowStep | undefined
  isWatched: boolean
  isUnused: boolean
  onDecide(step: WorkflowStep, approved: boolean): void
}) {
  return (
    <VStack gap={1}>
      <HStack gap={2} vAlign="center">
        <IconTile icon={NODE_ICON[node.kind]} hue={NODE_HUE[node.kind]} size="xs" />
        <StackItem size="fill"><Text weight="medium" maxLines={1}>{String(node.fields.stepName ?? '') || NODE_LABEL[node.kind]}</Text></StackItem>
        {step !== undefined && !isUnused && <StepState step={step} hasTime={isWatched} />}
      </HStack>
      {line !== '' && <Text type="supporting" color="secondary" maxLines={2}>{line}</Text>}
      {isWatched && step?.status === 'approval' && (
        <HStack gap={1} className="nodrag nopan" xstyle={styles.above} onClick={(event: MouseEvent) => { event.stopPropagation() }}>
          {step.session_id === null
            ? <><Button label="Approve" size="sm" variant="primary" onClick={() => { onDecide(step, true) }} /><Button label="Decline" size="sm" variant="ghost" onClick={() => { onDecide(step, false) }} /></>
            : <Button label="Answer in chat" size="sm" variant="primary" href={`/c/${step.session_id}`} />}
        </HStack>
      )}
    </VStack>
  )
}

export function WorkflowNodeCard({ data, selected }: NodeProps<StepNode>) {
  const { node, line, step, isWatched = false, isUnused = false } = data
  const status = isWatched ? step?.status : undefined
  const name = String(node.fields.stepName ?? '') || NODE_LABEL[node.kind]
  const out = ways(node)
  // The engine measures ports once; it has to be told when a step gets or loses one.
  const ports = JSON.stringify([out, node.fields.errorPath === true, status === 'approval'])
  const remeasure = useUpdateNodeInternals()
  useEffect(() => remeasure(node.id), [node.id, ports, remeasure])
  const actions = useContext(CardActions)
  const [pointed, setPointed] = useState(false)
  const act = (action: (id: string) => void) => (event: MouseEvent) => { event.stopPropagation(); action(node.id) }
  return (
    <div onMouseEnter={() => setPointed(true)} onMouseLeave={() => setPointed(false)} data-step-status={status} {...stylex.props(cardStyles.whole, isUnused && cardStyles.unused)}>
    <div {...stylex.props(styles.actions, (pointed || selected) && styles.shown)}>
      <HStack gap={0.5} className="nodrag nopan">
        <IconButton label={`Duplicate ${name}`} tooltip="Duplicate" size="sm" variant="secondary" icon={<Icon icon={DocumentDuplicateIcon} size="sm" />} onClick={act(actions.duplicate)} />
        <IconButton label={`Delete ${name}`} tooltip="Delete" size="sm" variant="secondary" icon={<Icon icon={TrashIcon} size="sm" />} onClick={act(actions.remove)} />
      </HStack>
    </div>
    <Card width={NODE_WIDTH} padding={3} {...(out.length > 2 ? { minHeight: out.length * 24 } : {})} variant={isAnnotation(node.kind) ? 'muted' : selected ? 'blue' : 'default'} xstyle={[cardStyles.card, status === 'running' && cardStyles.running, status === 'approval' && cardStyles.approval, status === 'failed' && cardStyles.failed]}>
      <VStack gap={1}>
        <StepFace node={node} line={line} step={step} isWatched={isWatched} isUnused={isUnused} onDecide={actions.decide} />
        {node.kind === 'condition' && (
          <HStack hAlign="end"><Text type="supporting" color="secondary">yes ↑ · no ↓</Text></HStack>
        )}
        {(node.kind === 'switch' || out.length > 1) && node.kind !== 'condition' && <HStack hAlign="end"><Text type="supporting" color="secondary" maxLines={1}>{out.map((way) => wayTitle(node, way ?? '')).join(' · ')}</Text></HStack>}
      </VStack>
      {takesInput(node.kind) && <Handle type="target" position={Position.Left} aria-label="Input" />}
      {out.map((way, index) => (
        <Handle key={way ?? 'out'} {...(way === undefined ? {} : { id: way })} type="source" position={Position.Right} style={out.length > 1 ? { top: `${((index + 1) * 100) / (out.length + 1)}%` } : undefined} aria-label={way === undefined ? 'Output' : wayTitle(node, way)} title={way === undefined ? undefined : wayTitle(node, way)} />
      ))}
      {node.fields.errorPath === true && <Handle id="error" type="source" position={Position.Bottom} aria-label="When it fails" title="When it fails" />}
    </Card>
    </div>
  )
}
