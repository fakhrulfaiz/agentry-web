/** Testing one step: the earlier steps with no data are run first, one after another. */
import type { WorkflowGraph, WorkflowNode, WorkflowStep } from '@/api/types'
import { upstream } from '@/workflows/data'

/** Kinds that do something when run alone; the others have their data already or only pass it on. */
const RUNS: WorkflowNode['kind'][] = ['agent', 'llm', 'code', 'http', 'app', 'addon', 'tool', 'set', 'output', 'condition', 'switch']
const PASSES: WorkflowNode['kind'][] = ['wait', 'approval']

export const missingBefore = (graph: WorkflowGraph, nodeId: string, have: ReadonlyMap<string, string>): WorkflowNode[] =>
  upstream(graph, nodeId).filter((node) => RUNS.includes(node.kind) && !have.has(node.id))

export async function testStep({ graph, nodeId, have, sample, run }: {
  graph: WorkflowGraph
  nodeId: string
  /** Results already known, by node id. */
  have: ReadonlyMap<string, string>
  sample?: string
  run(node: WorkflowNode, input: string | undefined, results: Record<string, string>): Promise<WorkflowStep>
}): Promise<WorkflowStep> {
  const results: Record<string, string> = Object.fromEntries(have)
  for (const node of upstream(graph, nodeId)) {
    if (results[node.id] !== undefined) continue
    if (PASSES.includes(node.kind)) {
      const before = graph.edges.find((edge) => edge.to === node.id)
      const value = before === undefined ? undefined : results[before.from]
      if (value !== undefined) results[node.id] = value
      continue
    }
    if (!RUNS.includes(node.kind)) continue
    const step = await run(node, undefined, results)
    // A step set to carry on, or with a failure wire, hands its error to what comes after.
    const handled = step.status === 'failed' && (node.fields.onError === 'continue' || node.fields.errorPath === true)
    if (step.status !== 'done' && !handled) return step
    results[node.id] = (handled ? step.error : step.output) ?? ''
  }
  return run(graph.nodes.find((node) => node.id === nodeId)!, sample, results)
}
