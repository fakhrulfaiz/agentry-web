import { describe, expect, it } from 'vitest'
import type { WorkflowGraph, WorkflowStep, WorkflowStepStatus } from '@/api/types'
import { canvasRun } from '@/workflows/canvas-run'

const node = (id: string, kind = 'set') => ({ id, kind, at: { x: 0, y: 0 }, fields: {} })
const edge = (from: string, to: string, branch?: string) => ({ id: `${from}-${to}`, from, to, type: 'text', ...(branch === undefined ? {} : { branch }) })
const graph = { nodes: [node('t', 'trigger'), node('if', 'condition'), node('a'), node('b'), node('note', 'note')], edges: [edge('t', 'if'), edge('if', 'a', 'yes'), edge('if', 'b', 'no')] } as unknown as WorkflowGraph
const step = (node_id: string, status: WorkflowStepStatus, branch: string | null = null) => [node_id, { id: node_id, node_id, status, branch } as unknown as WorkflowStep] as const

describe('what a run did on the canvas', () => {
  it('colours the way taken and leaves the other out', () => {
    const live = canvasRun(graph, { ended_at: null }, new Map([step('t', 'done'), step('if', 'done', 'yes'), step('a', 'running')]))
    expect(Object.fromEntries(live.edges)).toEqual({ 't-if': 'passed', 'if-a': 'passing', 'if-b': 'unused' })
    // Not known yet: it may still be reached.
    expect([...live.unused]).toEqual([])
    const over = canvasRun(graph, { ended_at: 9 }, new Map([step('t', 'done'), step('if', 'done', 'yes'), step('a', 'done')]))
    expect(over.edges.get('if-a')).toBe('passed')
    expect([...over.unused]).toEqual(['b'])
  })

  it('goes on by the failure line of a failed step only', () => {
    const failing = { nodes: [node('a'), node('b'), node('c')], edges: [edge('a', 'b'), edge('a', 'c', 'error')] } as unknown as WorkflowGraph
    const run = canvasRun(failing, { ended_at: 9 }, new Map([step('a', 'failed', 'error'), step('c', 'done')]))
    expect(Object.fromEntries(run.edges)).toEqual({ 'a-b': 'unused', 'a-c': 'passed' })
  })
})
