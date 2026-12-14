import { describe, expect, it } from 'vitest'
import type { WorkflowGraph, WorkflowNode, WorkflowNodeKind } from '@/api/types'
import { canConnect, connect, newNode, remove, stepName, tidy } from '@/workflows/graph'

const node = (id: string, kind: WorkflowNodeKind): WorkflowNode => ({ id, kind, at: { x: 0, y: 0 }, fields: {} })
const graph: WorkflowGraph = {
  nodes: [node('t', 'trigger'), node('c', 'condition'), node('a', 'llm'), node('o', 'output'), node('n', 'note')],
  edges: [{ id: 'e1', from: 't', to: 'c', type: 'text' }],
}

describe('workflow graph editing', () => {
  it('only wires what the API would accept', () => {
    expect(canConnect(graph, 'c', 'a', 'yes')).toBe(true)
    expect(canConnect(graph, 'c', 'a')).toBe(false) // a condition needs a branch
    expect(canConnect(graph, 'a', 't')).toBe(false) // a trigger takes no input
    expect(canConnect(graph, 'o', 'a')).toBe(false) // an output gives none
    expect(canConnect(graph, 'n', 'a')).toBe(false) // notes take no wires
    expect(canConnect(graph, 't', 'c')).toBe(false) // already wired
    expect(canConnect(connect(graph, 'c', 'a', 'yes'), 'a', 'c')).toBe(false) // loop
  })

  it('removes a node with its wires', () => {
    expect(remove(graph, ['c'], [])).toEqual({ nodes: graph.nodes.filter((n) => n.id !== 'c'), edges: [] })
  })

  it('makes new steps the API accepts as they are', () => {
    expect(newNode('condition', { x: 1, y: 2 }, {}).fields).toMatchObject({ operator: 'contains' })
    expect(newNode('output', { x: 0, y: 0 }, {}).fields).toMatchObject({ target: 'notify' })
    expect(newNode('trigger', { x: 0, y: 0 }, {}).fields).toMatchObject({ triggerType: 'manual' })
    expect(newNode('agent', { x: 0, y: 0 }, { agentId: 'agentry' }).fields).toMatchObject({ agentId: 'agentry' })
  })

  it('tidies into columns that follow the wires', () => {
    const at = Object.fromEntries(tidy(connect(graph, 'c', 'a', 'yes')).nodes.map((n) => [n.id, n.at]))
    expect(at['t']!.x).toBeLessThan(at['c']!.x)
    expect(at['c']!.x).toBeLessThan(at['a']!.x)
  })
})

describe('the newer steps', () => {
  it('come filled in, take wires both ways, and get a name of their own', () => {
    const code = { ...newNode('code', { x: 0, y: 0 }, {}), id: 'k' }
    const http = { ...newNode('http', { x: 0, y: 0 }, {}), id: 'g' }
    expect([code.fields, http.fields]).toEqual([{ language: 'python', code: expect.any(String), sandboxId: '' }, { method: 'GET', url: '' }])
    expect(canConnect({ nodes: [code, http], edges: [] }, 'k', 'g')).toBe(true)
    const nodes = [{ ...code, fields: { ...code.fields, stepName: 'Code' } }, { ...code, id: 'k2', fields: { ...code.fields, stepName: 'Code 2' } }]
    expect([stepName({ nodes, edges: [] }, 'code'), stepName({ nodes, edges: [] }, 'http')]).toEqual(['Code 3', 'HTTP request'])
  })
})
