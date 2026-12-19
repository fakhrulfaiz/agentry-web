import { describe, expect, it } from 'vitest'
import type { WorkflowGraph, WorkflowNode, WorkflowNodeKind } from '@/api/types'
import { canConnect, connect, decisionChoices, testMessage, edit, newNode, nodeMode, remove, schemaFields, stepName, tidy, ways } from '@/workflows/graph'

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

describe('model step modes', () => {
  const router = (fields: WorkflowNode['fields'] = {}): WorkflowNode => ({ id: 'r', kind: 'llm', at: { x: 0, y: 0 }, fields: { mode: 'decide', choices: 'billing: money\nsupport: broken', ...fields } })
  const flow = (r: WorkflowNode): WorkflowGraph => ({
    nodes: [node('t', 'trigger'), r, node('o1', 'output'), node('o2', 'output')],
    edges: [{ id: 'e1', from: 'r', to: 'o1', type: 'text', branch: 'billing' }, { id: 'e2', from: 'r', to: 'o2', type: 'text', branch: 'support' }],
  })

  it('a decide step has its choices and else as ways', () => {
    expect(ways(router())).toEqual(['billing', 'support', 'else'])
    expect(decisionChoices(router())).toEqual([{ name: 'billing', description: 'money' }, { name: 'support', description: 'broken' }])
  })

  it('a generate step has the plain way only', () => {
    expect(nodeMode(node('g', 'llm'))).toBe('generate')
    expect(ways(node('g', 'llm'))).toEqual([undefined])
  })

  it('two choices can both be connected from one decide step', () => {
    const base = flow(router())
    const first = connect({ ...base, edges: [] }, 'r', 'o1', 'billing')
    expect(canConnect(first, 'r', 'o2', 'support')).toBe(true)
    expect(connect(first, 'r', 'o2', 'support').edges).toHaveLength(2)
    expect(canConnect(first, 'r', 'o2', 'sales')).toBe(false)
  })

  it('renaming a choice keeps its wire', () => {
    const next = edit(flow(router()), router({ choices: 'invoices: money\nsupport: broken' }))
    expect(next.edges.map((wire) => wire.branch)).toEqual(['invoices', 'support'])
  })

  it('removing a choice drops its wire', () => {
    const next = edit(flow(router()), router({ choices: 'billing: money' }))
    expect(next.edges.map((wire) => wire.branch)).toEqual(['billing'])
  })

  it('reads structured fields', () => {
    expect(schemaFields(router({ mode: 'structured', schema: 'total: number: amount' }))).toEqual([{ name: 'total', type: 'number', description: 'amount' }])
  })
})

describe('publish state', () => {
  it('tells a draft from a published workflow and from one with edits waiting', async () => {
    const { publishState } = await import('@/workflows/publish')
    expect(publishState({ published: null })).toBe('draft')
    expect(publishState({ published: { revision: 1, at: 1 } })).toBe('published')
    expect(publishState({ published: { revision: 1, at: 1 }, changed: true })).toBe('changed')
    expect(publishState({})).toBe('published')
  })
})

describe('test message', () => {
  it('is the first trigger\'s message, or nothing', () => {
    const trigger = (text: string): WorkflowNode => ({ id: 't', kind: 'trigger', at: { x: 0, y: 0 }, fields: text === '' ? {} : { testMessage: text } })
    expect(testMessage({ nodes: [trigger('')], edges: [] })).toBeUndefined()
    expect(testMessage({ nodes: [trigger('my invoice is wrong')], edges: [] })).toBe('my invoice is wrong')
  })
})
