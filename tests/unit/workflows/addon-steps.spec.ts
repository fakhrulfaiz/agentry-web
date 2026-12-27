import { describe, expect, it } from 'vitest'
import type { WorkflowGraph } from '@/api/types'
import { inWords } from '@/workflows/data'
import { isAllowed } from '@/server/allowlist'
import { addonFields, canConnect, connect, edit, newNode, testMessage, ways, wayTitle } from '@/workflows/graph'
import { tracepage } from '../../fixtures/addon'

describe('a step an add-on brings', () => {
  const step = { ...newNode('addon', { x: 0, y: 0 }, {}), fields: addonFields(tracepage, tracepage.manifest.nodes[0]!) }
  const after = newNode('output', { x: 300, y: 0 }, {})
  const graph: WorkflowGraph = { nodes: [step, after], edges: [] }

  it('starts with the defaults and leaves by the ways the add-on names', () => {
    expect(step.fields).toMatchObject({ addon: tracepage.id, node: 'extract', 'with.limit': 5, ways: 'ready: Ready\nneeds_review: Needs review' })
    expect(ways(step)).toEqual(['ready', 'needs_review'])
    expect(wayTitle(step, 'needs_review')).toBe('Needs review')
    expect(canConnect(graph, step.id, after.id, 'needs_review')).toBe(true)
    expect(canConnect(graph, step.id, after.id)).toBe(false)
  })

  it('drops the wire of a way the add-on took away', () => {
    const wired = connect(graph, step.id, after.id, 'needs_review')
    expect(edit(wired, { ...step, fields: { ...step.fields, ways: 'ready: Ready' } }).edges).toEqual([])
  })
})

it('runs with the test files of the trigger beside its message', () => {
  const file = { file: 'wf_1/x/a.pdf', name: 'a.pdf', media_type: 'application/pdf', bytes: 3 }
  const trigger = newNode('trigger', { x: 0, y: 0 }, {})
  trigger.fields.testMessage = 'hello'
  expect(testMessage({ nodes: [trigger], edges: [] })).toBe('hello')
  trigger.fields.testFiles = JSON.stringify([file])
  expect(inWords(JSON.stringify([file]))).toBe('a.pdf')
  expect(JSON.parse(testMessage({ nodes: [trigger], edges: [] })!)).toEqual({ text: 'hello', files: [file] })
})

it('lets the add-on routes through, and nothing under them', () => {
  const one = `/agents/addons/${tracepage.id}`
  for (const [method, path] of [['GET', '/agents/addons'], ['POST', '/agents/addons'], ['POST', one], ['DELETE', one], ['POST', `${one}/check`]] as const) expect(isAllowed(method, path)).toBe(true)
  for (const [method, path] of [['GET', `${one}/key`], ['PUT', one], ['POST', '/agents/addons/other/check']] as const) expect(isAllowed(method, path)).toBe(false)
})
