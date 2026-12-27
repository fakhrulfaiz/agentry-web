'use client'

/** The runs of a workflow and the steps of the chosen one, with what you can do about them. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Divider } from '@astryxdesign/core/Divider'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/api/client'
import type { WorkflowGraph, WorkflowRun, WorkflowStep } from '@/api/types'
import { NODE_LABEL } from '@/workflows/graph'
import { STATUS, tookWords } from '@/ui/workflows/node-look'
import { StepState } from '@/ui/workflows/StepState'
import type { useWorkflowRuns } from '@/ui/workflows/use-workflow'
import { useNow } from '@/ui/chat/use-now'
import { Card } from '@astryxdesign/core/Card'
import { BranchPicture } from '@/ui/shared/BranchPicture'
import { useLanesAxis } from '@/ui/trajectory/use-lanes-axis'
import { runLanes } from '@/workflows/run-lanes'

/** The run as a picture: which steps ran at the same time, and how long each took. A click goes to the step, on the canvas and below. */
function RunPicture({ run, graph, steps, nameOf, onPick }: { run: WorkflowRun; graph: WorkflowGraph; steps: readonly WorkflowStep[]; nameOf(nodeId: string): string; onPick(stepId: string): void }) {
  const isLive = run.ended_at === null
  const now = useNow(isLive)
  const lanes = runLanes(graph, steps, nameOf)
  const spans = useMemo(() => [{ start: run.started_at, ...(run.ended_at === null ? {} : { end: run.ended_at }) }], [run.started_at, run.ended_at])
  const axis = useLanesAxis(lanes, spans, now)
  if (axis === null || steps.length < 2) return null
  return (
    <Card padding={2}>
      <BranchPicture
        lanes={lanes}
        scale={axis.scale}
        marks={axis.marks}
        now={now}
        names="above"
        label="Steps of this run, over time"
        isLive={isLive}
        onSelect={(bar) => { onPick(bar.id) }}
      />
    </Card>
  )
}

const styles = stylex.create({
  output: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxBlockSize: 320, overflowY: 'auto' },
})

/** JSON on lines of its own; other text as it is. */
function readableOutput(text: string): string {
  if (!/^\s*[[{]/.test(text)) return text
  try { return JSON.stringify(JSON.parse(text), null, 2) } catch { return text }
}

/** One step on one line; it opens for what came out. Open from the start when it failed or needs you. */
function StepRow({ step, name, took, isPicked, onDecide, onRetry, onFocus }: {
  step: WorkflowStep
  name: string
  /** The ways it took, in words. */
  took: string
  /** Set when its bar was clicked; a new object each time. */
  isPicked: object | null
  onDecide(step: WorkflowStep, approved: boolean): void
  onRetry(): void
  /** It was opened by hand. */
  onFocus(): void
}) {
  const wantsYou = step.status === 'failed' || step.status === 'approval'
  const [isOpen, setIsOpen] = useState(wantsYou)
  const row = useRef<HTMLDivElement | null>(null)
  // Answered or tried again: it folds.
  useEffect(() => { setIsOpen(wantsYou) }, [wantsYou])
  useEffect(() => {
    if (isPicked === null) return
    setIsOpen(true)
    row.current?.scrollIntoView({ block: 'nearest' })
  }, [isPicked])
  const text = step.error ?? step.output
  const isJson = text !== null && step.error === null && /^\s*[[{]/.test(text)
  const line = (
    <HStack gap={2} vAlign="center" width="100%" paddingBlock={2}>
      <StackItem size="fill"><Text weight="medium" maxLines={1}>{name}{took && <Text type="supporting" color="secondary">{` · ${took}`}</Text>}</Text></StackItem>
      <StepState step={step} />
    </HStack>
  )
  const canOpen = Boolean(text) || step.session_id !== null || wantsYou || step.status === 'stopped'
  return (
    <VStack ref={row} gap={0} data-testid="run-step">
      <Divider />
      {!canOpen ? line : (
        <Collapsible trigger={line} isOpen={isOpen} onOpenChange={(open) => {
          setIsOpen(open)
          if (open) onFocus()
        }}>
          <VStack gap={2} paddingBlock={1}>
            {text && <Text type={isJson ? 'code' : 'supporting'} size="sm" color={step.error === null ? 'secondary' : undefined} display="block" xstyle={styles.output}>{isJson ? readableOutput(text) : text}</Text>}
            <HStack gap={2} wrap="wrap">
              {step.status === 'approval' && step.session_id === null && (
                <>
                  <Button label="Approve" size="sm" variant="primary" onClick={() => { onDecide(step, true) }} />
                  <Button label="Decline" size="sm" variant="ghost" onClick={() => { onDecide(step, false) }} />
                </>
              )}
              {(step.status === 'failed' || step.status === 'stopped') && <Button label="Retry" size="sm" variant="secondary" onClick={onRetry} />}
              {step.session_id !== null && <Button label={step.status === 'approval' ? 'Answer in chat' : 'Open chat'} size="sm" variant={step.status === 'approval' ? 'primary' : 'ghost'} href={`/c/${step.session_id}`} />}
            </HStack>
          </VStack>
        </Collapsible>
      )}
    </VStack>
  )
}

export function WorkflowRuns({ workflowId, graph, state, onDecide, onFocus }: {
  workflowId: string
  graph: WorkflowGraph
  state: ReturnType<typeof useWorkflowRuns>
  onDecide(step: WorkflowStep, approved: boolean): void
  /** A step was picked in the picture. */
  onFocus(nodeId: string): void
}) {
  const [picked, setPicked] = useState<{ id: string } | null>(null)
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
          <RunPicture key={`picture-${detail.run.id}`} run={detail.run} graph={graph} steps={steps} nameOf={nameOf} onPick={(stepId) => {
            setPicked({ id: stepId })
            const step = steps.find((one) => one.id === stepId)
            if (step) onFocus(step.node_id)
          }} />
          <VStack gap={0}>
            {steps.map((step) => (
              <StepRow
                key={step.id}
                step={step}
                name={nameOf(step.node_id)}
                took={tookWords(step, graph.nodes.find((n) => n.id === step.node_id))}
                isPicked={picked?.id === step.id ? picked : null}
                onDecide={onDecide}
                onFocus={() => { onFocus(step.node_id) }}
                onRetry={() => void act(() => api.retryWorkflowStep(workflowId, detail.run.id, step.id), 'Could not retry.')}
              />
            ))}
          </VStack>
        </>
      )}
    </VStack>
  )
}
