import { describe, expect, it } from 'vitest'
import type { WorkflowEdge, WorkflowStep } from '@/api/types'
import { runLanes } from '@/workflows/run-lanes'

const edge = (from: string, to: string): WorkflowEdge => ({ id: `${from}-${to}`, from, to, type: 'text' })
const step = (id: string, started_at: number | null, ended_at: number | null, status: WorkflowStep['status'] = 'done') =>
  ({ id: `s_${id}`, node_id: id, run_id: 'r', attempt: 1, session_id: null, status, output: null, branch: null, input: null, error: null, started_at, ended_at }) as WorkflowStep
const lanes = (edges: WorkflowEdge[], steps: WorkflowStep[]) => runLanes({ edges }, steps, (id) => id.toUpperCase())

describe('a workflow run as lanes', () => {
  it('steps after each other share the main line', () => {
    expect(lanes([edge('a', 'b')], [step('b', 5, 9), step('a', 0, 5)])).toMatchObject([{ name: 'A', status: 'done', bars: [{ label: 'A' }, { label: 'B', start: 5, end: 9 }] }])
  })
  it('steps at the same time split, and meet in the step that waits for both', () => {
    const [main, side, ...rest] = lanes([edge('a', 'b'), edge('a', 'c'), edge('b', 'd'), edge('c', 'd')], [step('a', 0, 2), step('b', 2, 8), step('c', 2, 6, 'failed'), step('d', 8, 9)])
    expect(rest).toEqual([])
    expect(main.bars.map((b) => b.label)).toEqual(['A', 'B', 'D'])
    expect(side).toMatchObject({ name: 'C', parentId: main.id, forkAt: 2, joinAt: 8, status: 'failed', bars: [{ failed: true }] })
  })
  it('one that waits for the person has no end; a skipped one and one without a time are left out', () => {
    const [main] = lanes([edge('a', 'b'), edge('b', 'c')], [step('a', 0, 2), step('b', 2, null, 'approval'), step('c', null, null), step('x', 1, 1, 'skipped')])
    expect(main.status).toBe('needs')
    expect(main.bars).toHaveLength(2)
    expect(main.bars[1].end).toBeUndefined()
  })
})
