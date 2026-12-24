'use client'

/** One step on the canvas: what it is, its name, a line of what it does, its run state and its ports. */
import { Card } from '@astryxdesign/core/Card'
import { IconButton } from '@astryxdesign/core/IconButton'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { DocumentDuplicateIcon, TrashIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { createContext, useContext, useEffect, useState, type MouseEvent } from 'react'
import type { WorkflowNode, WorkflowStepStatus } from '@/api/types'
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@/ui/workflows/canvas/react'
import { isAnnotation, NODE_LABEL, takesInput, ways, wayTitle } from '@/workflows/graph'
import { NODE_ICON, STATUS } from '@/ui/workflows/node-look'

export type StepNode = Node<{ node: WorkflowNode; line: string; status?: WorkflowStepStatus }, 'step'>

export const NODE_WIDTH = 220

export const CardActions = createContext<{ duplicate(id: string): void; remove(id: string): void }>({ duplicate: () => {}, remove: () => {} })

const styles = stylex.create({
  // Sits on the card's top edge, inside the node, so pointing at a button keeps it shown.
  actions: { position: 'absolute', insetBlockStart: -30, insetInlineEnd: 0, paddingBlockEnd: 4, opacity: 0, pointerEvents: 'none' },
  shown: { opacity: 1, pointerEvents: 'auto' },
})

export function WorkflowNodeCard({ data, selected }: NodeProps<StepNode>) {
  const { node, line, status } = data
  const name = String(node.fields.stepName ?? '') || NODE_LABEL[node.kind]
  const out = ways(node)
  // The engine measures ports once; it has to be told when a step gets or loses one.
  const ports = JSON.stringify([out, node.fields.errorPath === true])
  const remeasure = useUpdateNodeInternals()
  useEffect(() => remeasure(node.id), [node.id, ports, remeasure])
  const actions = useContext(CardActions)
  const [pointed, setPointed] = useState(false)
  const act = (action: (id: string) => void) => (event: MouseEvent) => { event.stopPropagation(); action(node.id) }
  return (
    <div onMouseEnter={() => setPointed(true)} onMouseLeave={() => setPointed(false)}>
    <div {...stylex.props(styles.actions, (pointed || selected) && styles.shown)}>
      <HStack gap={0.5} className="nodrag nopan">
        <IconButton label={`Duplicate ${name}`} tooltip="Duplicate" size="sm" variant="secondary" icon={<Icon icon={DocumentDuplicateIcon} size="sm" />} onClick={act(actions.duplicate)} />
        <IconButton label={`Delete ${name}`} tooltip="Delete" size="sm" variant="secondary" icon={<Icon icon={TrashIcon} size="sm" />} onClick={act(actions.remove)} />
      </HStack>
    </div>
    <Card width={NODE_WIDTH} padding={3} {...(out.length > 2 ? { minHeight: out.length * 24 } : {})} variant={isAnnotation(node.kind) ? 'muted' : selected ? 'blue' : 'default'}>
      <VStack gap={1}>
        <HStack gap={2} vAlign="center">
          <Icon icon={NODE_ICON[node.kind]} size="sm" color={selected ? 'accent' : 'secondary'} />
          <StackItem size="fill"><Text weight="medium" maxLines={1}>{name}</Text></StackItem>
          {status !== undefined && <StatusDot variant={STATUS[status].variant} label={STATUS[status].words} tooltip={STATUS[status].words} isPulsing={status === 'running'} />}
        </HStack>
        {line !== '' && <Text type="supporting" color="secondary" maxLines={2}>{line}</Text>}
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
