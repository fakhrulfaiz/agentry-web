import { describe, expect, it } from 'vitest'
import type { WorkflowGraph, WorkflowNode } from '@/api/types'
import { canConnect, duplicate, edit } from '@/workflows/graph'
import { fill, rows, upstream } from '@/workflows/data'

const node = (id: string, kind: WorkflowNode['kind'], fields: WorkflowNode['fields'] = {}): WorkflowNode => ({ id, kind, at: { x: 0, y: 0 }, fields: { stepName: id, ...fields } })
const wire = (from: string, to: string, branch?: string) => ({ id: `${from}-${to}-${branch ?? ''}`, from, to, type: 'text' as const, ...(branch ? { branch } : {}) })

describe('picking data', () => {
  it('lists every step before this one, nearest last', () => {
    const graph: WorkflowGraph = { nodes: [node('a', 'trigger'), node('b', 'llm'), node('c', 'http'), node('d', 'llm')], edges: [wire('a', 'b'), wire('b', 'c')] }
    expect(upstream(graph, 'c').map((n) => n.id)).toEqual(['a', 'b'])
  })

  it('gives each field of a result its reference and value', () => {
    expect(rows('Fetch', '{"n":8,"items":[{"name":"x"}]}').map((r) => [r.depth, r.reference, r.value])).toEqual([
      [0, '{{Fetch}}', '{"n":8,"items":[{"name":"x"}]}'], [1, '{{Fetch.n}}', '8'], [1, '{{Fetch.items}}', '[{"name":"x"}]'],
      [2, '{{Fetch.items.0}}', '{"name":"x"}'], [3, '{{Fetch.items.0.name}}', 'x'],
    ])
    expect(rows('Ask', 'plain words')).toHaveLength(1)
  })

  it('previews a box the way the server fills it', () => {
    const results = new Map([['Fetch', '{"n":8}']])
    expect(fill('{{input}} {{Fetch.n}} {{Nobody}} {{secret:KEY}}', { input: 'in', byName: results })).toBe('in 8 {{Nobody}} {{secret:KEY}}')
  })
})

describe('wires', () => {
  const graph: WorkflowGraph = { nodes: [node('s', 'switch', { cases: 'red\nblue' }), node('t', 'llm'), node('h', 'http'), node('p', 'prompt')], edges: [wire('s', 't', 'red')] }

  it('leave a switch by a case or else, and a failing step by its error way', () => {
    expect([canConnect(graph, 's', 'h', 'blue'), canConnect(graph, 's', 'h', 'else'), canConnect(graph, 's', 'h', 'green'), canConnect(graph, 'h', 't', 'error'), canConnect(graph, 'p', 't', 'error')])
      .toEqual([true, true, false, true, false])
  })

  it('stay on a case that is renamed, and go with one that is removed', () => {
    const renamed = edit(graph, { ...graph.nodes[0]!, fields: { cases: 'crimson\nblue' } })
    expect(renamed.edges.map((e) => e.branch)).toEqual(['crimson'])
    expect(edit(graph, { ...graph.nodes[0]!, fields: { cases: 'blue' } }).edges).toEqual([])
  })
})

describe('duplicating a step', () => {
  it('copies its settings under a new id and name, without its wires', () => {
    const graph: WorkflowGraph = { nodes: [node('a', 'llm', { stepName: 'Model', prompt: 'hi' })], edges: [] }
    const { graph: next, id } = duplicate(graph, 'a')
    expect(next.nodes[1]).toMatchObject({ id, kind: 'llm', fields: { stepName: 'Model 2', prompt: 'hi' }, at: { x: 0, y: 130 } })
    expect(id).not.toBe('a')
    expect(next.edges).toEqual([])
  })
})
