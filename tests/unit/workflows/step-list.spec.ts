import { describe, expect, it } from 'vitest'
import type { WorkflowGraph } from '@/api/types'
import { stepGroups } from '@/workflows/step-list'

const node = (id: string, y: number, kind = 'set') => ({ id, kind, at: { x: 0, y }, fields: { stepName: id } })
const edge = (from: string, to: string, branch?: string) => ({ id: `${from}-${to}`, from, to, type: 'text', ...(branch === undefined ? {} : { branch }) })

describe('a workflow as a list', () => {
  it('groups steps that run at the same time and says what a branch follows', () => {
    const graph = {
      nodes: [node('Send', 0), node('Stock', 200), node('Sales', 0), node('Start', 0, 'trigger'), node('Good?', 0, 'condition'), node('Warn', 200), node('Memo', 0, 'note')],
      edges: [edge('Start', 'Sales'), edge('Start', 'Stock'), edge('Sales', 'Good?'), edge('Stock', 'Good?'), edge('Good?', 'Send', 'yes'), edge('Good?', 'Warn', 'no')],
    } as unknown as WorkflowGraph
    expect(stepGroups(graph).map((group) => group.map(({ node: one, after }) => [one.id, after]))).toEqual([
      [['Start', undefined]], [['Sales', undefined], ['Stock', undefined]], [['Good?', undefined]], [['Send', 'Good? · yes'], ['Warn', 'Good? · no']],
    ])
  })

  it('names what a step follows when it is not everything above', () => {
    const graph = { nodes: [node('A', 0), node('B', 0), node('C', 100), node('D', 0)], edges: [edge('A', 'B'), edge('A', 'C'), edge('B', 'D')] } as unknown as WorkflowGraph
    expect(stepGroups(graph).at(-1)).toMatchObject([{ after: 'After B' }])
  })
})
