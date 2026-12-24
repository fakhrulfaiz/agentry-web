'use client'

/** The runs of a workflow and the steps of the chosen one, with what you can do about them. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Divider } from '@astryxdesign/core/Divider'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { api } from '@/api/client'
import type { WorkflowGraph } from '@/api/types'
import { NODE_LABEL } from '@/workflows/graph'
import { STATUS, tookWords } from '@/ui/workflows/node-look'
import type { useWorkflowRuns } from '@/ui/workflows/use-workflow'

export function WorkflowRuns({ workflowId, graph, state }: {
  workflowId: string
  graph: WorkflowGraph
  state: ReturnType<typeof useWorkflowRuns>
}) {
  const { runs, detail, error, act, choose } = state
  const nameOf = (nodeId: string) => {
    const node = graph.nodes.find((n) => n.id === nodeId)
    return node ? String(node.fields.stepName ?? '') || NODE_LABEL[node.kind] : 'Removed step'
  }
  // Only the last attempt of a step counts.
  const steps = [...new Map((detail?.steps ?? []).map((step) => [step.node_id, step])).values()]

  return (
    <VStack gap={3}>
      <Heading level={2}>Runs</Heading>
      {error !== null && <Banner status="error" title={error} />}
      {runs?.length === 0 && <Text type="supporting" color="secondary">Not run yet.</Text>}
      {runs !== null && runs.length > 0 && detail && (
        <>
          <Selector
            label="Run"
            isLabelHidden
            value={detail.run.id}
            onChange={(id) => choose(id)}
            options={runs.map((run) => ({ value: run.id, label: `#${run.number} · ${STATUS[run.status].words} · ${new Date(run.started_at * 1000).toLocaleString()}` }))}
          />
          {detail.run.error !== null && <Banner status="error" title={detail.run.error} />}
          {steps.map((step) => {
            const took = tookWords(step, graph.nodes.find((n) => n.id === step.node_id))
            return (
            <VStack key={step.id} gap={1}>
              <Divider />
              <HStack gap={2} vAlign="center">
                <StatusDot variant={STATUS[step.status].variant} label={STATUS[step.status].words} isPulsing={step.status === 'running'} />
                <StackItem size="fill"><Text weight="medium" maxLines={1}>{nameOf(step.node_id)}</Text></StackItem>
                <Text type="supporting" color="secondary">{STATUS[step.status].words}{took ? `: ${took}` : ''}</Text>
              </HStack>
              {(step.error ?? step.output) && <Text type="supporting" color="secondary" maxLines={4}>{step.error ?? step.output}</Text>}
              <HStack gap={2} wrap="wrap">
                {step.status === 'approval' && step.session_id === null && (
                  <>
                    <Button label="Approve" size="sm" variant="primary" onClick={() => void act(() => api.decideWorkflowStep(workflowId, detail.run.id, step.id, true), 'Could not approve.')} />
                    <Button label="Decline" size="sm" variant="secondary" onClick={() => void act(() => api.decideWorkflowStep(workflowId, detail.run.id, step.id, false), 'Could not decline.')} />
                  </>
                )}
                {(step.status === 'failed' || step.status === 'stopped') && <Button label="Retry" size="sm" variant="secondary" onClick={() => void act(() => api.retryWorkflowStep(workflowId, detail.run.id, step.id), 'Could not retry.')} />}
                {step.session_id !== null && <Button label={step.status === 'approval' ? 'Answer in chat' : 'Open chat'} size="sm" variant={step.status === 'approval' ? 'primary' : 'ghost'} href={`/c/${step.session_id}`} />}
              </HStack>
            </VStack>
            )
          })}
        </>
      )}
    </VStack>
  )
}
