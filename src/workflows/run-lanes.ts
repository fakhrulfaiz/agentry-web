/** A workflow run as lanes: steps after each other share a line, steps at the same time get lines of their own. Pure. */
import type { Lane, LaneStatus } from '@/agents/branches'
import type { WorkflowGraph, WorkflowStep, WorkflowStepStatus } from '@/api/types'

const LANE_STATUS: Record<WorkflowStepStatus, LaneStatus> = { running: 'working', approval: 'needs', done: 'done', failed: 'failed', stopped: 'stopped', skipped: 'done' }
/** Worst first: what a line with several steps says. */
const WEIGHT: LaneStatus[] = ['needs', 'failed', 'working', 'stopped', 'done']

/**
 * @param steps - the last attempt of each step.
 * @param nameOf - a step's name.
 * @returns the main line first; empty when no step has a time.
 */
export function runLanes(graph: Pick<WorkflowGraph, 'edges'>, steps: readonly WorkflowStep[], nameOf: (nodeId: string) => string): Lane[] {
  const timed = steps.filter((step) => step.started_at !== null && step.status !== 'skipped').sort((a, b) => a.started_at! - b.started_at!)
  const lanes: (Lane & { last: string })[] = []
  const laneOf = new Map<string, Lane & { last: string }>()
  for (const step of timed) {
    const before = graph.edges.filter((edge) => edge.to === step.node_id).flatMap((edge) => laneOf.get(edge.from) ?? [])
    // It goes on where a step before it was the last one: the line nearest to the main one.
    const free = lanes.find((lane) => before.includes(lane) && graph.edges.some((edge) => edge.from === lane.last && edge.to === step.node_id))
    let lane = free ?? (lanes.length === 0 ? undefined : null)
    if (lane == null) {
      const parent = before[0] ?? lanes[0]
      const fork = lane === null && parent !== undefined ? { parentId: parent.id, forkAt: parent.bars.findLast((bar) => (bar.end ?? Infinity) <= step.started_at!)?.end ?? step.started_at! } : {}
      lane = { id: step.id, name: nameOf(step.node_id), status: 'done', bars: [], last: step.node_id, ...fork }
      lanes.push(lane)
    }
    // Lines that meet in this step end here.
    for (const other of before) if (other !== lane && other.parentId !== undefined && other.joinAt === undefined) other.joinAt = step.started_at!
    const ended = step.ended_at ?? (step.status === 'running' || step.status === 'approval' ? undefined : step.started_at!)
    lane.bars.push({ id: step.id, ids: [step.id], label: nameOf(step.node_id), start: step.started_at!, ...(ended === undefined ? {} : { end: ended }), failed: step.status === 'failed' })
    lane.status = WEIGHT[Math.min(WEIGHT.indexOf(lane.status), WEIGHT.indexOf(LANE_STATUS[step.status]))]
    lane.last = step.node_id
    laneOf.set(step.node_id, lane)
  }
  return lanes.map(({ last: _last, ...lane }) => lane)
}
