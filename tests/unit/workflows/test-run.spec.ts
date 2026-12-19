import { describe, expect, it, vi } from 'vitest'
import type { WorkflowGraph, WorkflowNode, WorkflowStep } from '@/api/types'
import { chipOf, readable, segments, typeOf } from '@/workflows/template'
import { missingBefore, testStep } from '@/workflows/test-run'

const node = (id: string, kind: WorkflowNode['kind'], fields: WorkflowNode['fields'] = {}): WorkflowNode => ({ id, kind, at: { x: 0, y: 0 }, fields: { stepName: id, ...fields } })
const wire = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, type: 'text' as const })
const graph: WorkflowGraph = {
  nodes: [node('t', 'trigger'), node('p', 'prompt'), node('http', 'http'), node('w', 'wait'), node('code', 'code'), node('end', 'set')],
  edges: [wire('t', 'http'), wire('p', 'http'), wire('http', 'w'), wire('w', 'code'), wire('code', 'end')],
}
const done = (output: string): WorkflowStep => ({ status: 'done', output, error: null }) as WorkflowStep

describe('testing one step', () => {
  it('runs the earlier steps that have no data, in order, and hands each the results so far', async () => {
    expect(missingBefore(graph, 'end', new Map()).map((n) => n.id)).toEqual(['http', 'code'])
    const calls: Array<[string, string | undefined, Record<string, string>]> = []
    const last = await testStep({ graph, nodeId: 'end', have: new Map(), sample: 'S', run: async (n, input, results) => { calls.push([n.id, input, { ...results }]); return done(`${n.id}!`) } })
    expect(calls).toEqual([['http', undefined, {}], ['code', undefined, { http: 'http!', w: 'http!' }], ['end', 'S', { http: 'http!', w: 'http!', code: 'code!' }]])
    expect(last.output).toBe('end!')
  })

  it('skips steps that already have data, and stops where one fails', async () => {
    expect(missingBefore(graph, 'end', new Map([['http', 'x']])).map((n) => n.id)).toEqual(['code'])
    const run = vi.fn(async () => ({ status: 'failed', output: null, error: 'boom' }) as WorkflowStep)
    expect((await testStep({ graph, nodeId: 'end', have: new Map(), run })).error).toBe('boom')
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('goes on past a failed step that is set to carry on', async () => {
    const carry: WorkflowGraph = { nodes: [node('a', 'http', { onError: 'continue' }), node('b', 'set')], edges: [wire('a', 'b')] }
    const last = await testStep({ graph: carry, nodeId: 'b', have: new Map(), run: async (n, _i, results) =>
      n.id === 'a' ? ({ status: 'failed', output: null, error: 'boom' }) as WorkflowStep : done(results.a!) })
    expect(last.output).toBe('boom')
  })
})

describe('a text with references', () => {
  it('splits into text and chips that join back unchanged', () => {
    const parts = segments('n={{ Fetch.a.b }}, {{input}}!')
    expect(parts).toEqual([{ text: 'n=' }, { reference: '{{ Fetch.a.b }}' }, { text: ', ' }, { reference: '{{input}}' }, { text: '!' }])
  })

  it('names a chip by its step and field, and flags a step that is not there', () => {
    const names = ['Fetch', 'Get v1.2']
    expect(chipOf('{{Get v1.2.name}}', names)).toEqual({ step: 'Get v1.2', path: 'name', known: true })
    expect(chipOf('{{item.sku}}', names)).toEqual({ step: 'Item', path: 'sku', known: true })
    expect(chipOf('{{Gone.x}}', names)).toEqual({ step: 'Gone', path: 'x', known: false })
    expect(readable('{{Fetch.n}} new')).toBe('[Fetch › n] new')
  })

  it('tells what kind of value a field holds', () => {
    expect(['hi', '3', 'true', '[1]', '{"a":1}', '2026-12-15T01:00:00Z', ''].map(typeOf)).toEqual(['text', 'number', 'boolean', 'list', 'object', 'date', 'empty'])
  })
})
