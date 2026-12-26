/** What a run did, for the canvas: which lines the work passed and which steps it left out. Pure. */
import type { WorkflowGraph, WorkflowRun, WorkflowStep } from '@/api/types'
import { isAnnotation } from '@/workflows/graph'

/** `passing`: the step it leads to is at work now. `unused`: the run went another way, or ended before. */
export type EdgeRun = 'passing' | 'passed' | 'unused'

export interface CanvasRun {
  edges: ReadonlyMap<string, EdgeRun>
  /** Steps the run did not use. */
  unused: ReadonlySet<string>
}

const GOING = ['running', 'approval']

/** Whether the work left a step by this branch. */
function took(step: WorkflowStep, branch: string | undefined): boolean {
  if (step.status !== 'done' && !(step.status === 'failed' && branch === 'error')) return false
  const taken = step.branches?.length ? step.branches : step.branch === null ? [] : [step.branch]
  if (branch === undefined) return !taken.includes('error')
  return taken.includes(branch) || (step.status === 'failed' && branch === 'error')
}

/** @param steps - the last attempt of each step, by node id. */
export function canvasRun(graph: Pick<WorkflowGraph, 'nodes' | 'edges'>, run: Pick<WorkflowRun, 'ended_at'>, steps: ReadonlyMap<string, WorkflowStep>): CanvasRun {
  const isOver = run.ended_at !== null
  const edges = new Map<string, EdgeRun>()
  for (const edge of graph.edges) {
    const from = steps.get(edge.from)
    const to = steps.get(edge.to)
    const isReached = to !== undefined && to.status !== 'skipped'
    if (from !== undefined && isReached && took(from, edge.branch)) edges.set(edge.id, GOING.includes(to.status) ? 'passing' : 'passed')
    else if (isOver || (from !== undefined && ['done', 'failed', 'skipped', 'stopped'].includes(from.status) && !took(from, edge.branch))) edges.set(edge.id, 'unused')
  }
  const unused = graph.nodes.filter((node) => !isAnnotation(node.kind)).map((node) => node.id).filter((id) => {
    const step = steps.get(id)
    return step === undefined ? isOver : step.status === 'skipped'
  })
  return { edges, unused: new Set(unused) }
}
