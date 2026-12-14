'use client'

/** One step on the canvas: what it is, its name, a line of what it does, its run state and its ports. */
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import type { WorkflowNode, WorkflowStepStatus } from '@/api/types'
import { Handle, Position, type Node, type NodeProps } from '@/ui/workflows/canvas/react'
import { givesOutput, isAnnotation, NODE_LABEL, takesInput } from '@/workflows/graph'
import { NODE_ICON, STATUS } from '@/ui/workflows/node-look'

export type StepNode = Node<{ node: WorkflowNode; line: string; status?: WorkflowStepStatus }, 'step'>

export const NODE_WIDTH = 220

export function WorkflowNodeCard({ data, selected }: NodeProps<StepNode>) {
  const { node, line, status } = data
  const name = String(node.fields.stepName ?? '') || NODE_LABEL[node.kind]
  return (
    <Card width={NODE_WIDTH} padding={3} variant={isAnnotation(node.kind) ? 'muted' : selected ? 'blue' : 'default'}>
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
      </VStack>
      {takesInput(node.kind) && <Handle type="target" position={Position.Left} aria-label="Input" />}
      {givesOutput(node.kind) && node.kind !== 'condition' && <Handle type="source" position={Position.Right} aria-label="Output" />}
      {node.kind === 'condition' && (
        <>
          <Handle id="yes" type="source" position={Position.Right} style={{ top: '30%' }} aria-label="Yes" />
          <Handle id="no" type="source" position={Position.Right} style={{ top: '70%' }} aria-label="No" />
        </>
      )}
    </Card>
  )
}
