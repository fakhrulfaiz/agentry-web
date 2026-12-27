/**
 * Pure editing of a workflow graph. The rules mirror the API's save check (`graph.ts` there), so
 * the editor never builds something the save would refuse.
 */
import type { Addon, AddonNode, WorkflowFile, WorkflowGraph, WorkflowNode, WorkflowNodeKind } from '@/api/types'

/** A way out of a step: `yes`/`no`, a switch case or `else`, or `error`. */
export type Branch = string

export const NODE_LABEL: Record<WorkflowNodeKind, string> = {
  trigger: 'Trigger', prompt: 'Text input', agent: 'Agent', llm: 'Model', code: 'Code', http: 'HTTP request', set: 'Set fields', app: 'App action', addon: 'Add-on step', tool: 'Tool', condition: 'Condition', switch: 'Switch', wait: 'Wait',
  approval: 'Approval', output: 'Notify', text: 'Text', note: 'Note', shape: 'Shape',
}

export const OPERATORS = [
  { value: 'contains', label: 'contains' },
  { value: 'equals', label: 'is exactly' },
  { value: 'not_contains', label: 'does not contain' },
  { value: 'starts_with', label: 'starts with' },
  { value: 'matches', label: 'matches the pattern' },
  { value: 'greater_than', label: 'is more than' },
  { value: 'less_than', label: 'is less than' },
  { value: 'not_empty', label: 'is not empty' },
  { value: 'empty', label: 'is empty' },
  { value: 'length_gt', label: 'is longer than' },
]

const WORKING: WorkflowNodeKind[] = ['agent', 'llm', 'code', 'http', 'app', 'addon', 'tool', 'set', 'output']
/** Steps that do work: they can be retried, limited in time, run for each item, and fail. */
export const canFail = (kind: WorkflowNodeKind): boolean => WORKING.includes(kind)
export const takesInput = (kind: WorkflowNodeKind): boolean => [...WORKING, 'condition', 'switch', 'wait', 'approval'].includes(kind)
export const givesOutput = (kind: WorkflowNodeKind): boolean => ['trigger', 'prompt', 'agent', 'llm', 'code', 'http', 'app', 'addon', 'tool', 'set', 'condition', 'switch', 'wait', 'approval'].includes(kind)
export const isAnnotation = (kind: WorkflowNodeKind): boolean => kind === 'text' || kind === 'note' || kind === 'shape'

const newId = (prefix: string): string => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`

const STARTER_CODE = 'import sys\n\ntext = sys.stdin.read()\nprint(text)\n'

/** A name no other step has, so `{{name}}` points at one step. */
export function stepName(graph: WorkflowGraph, kind: WorkflowNodeKind, title = NODE_LABEL[kind]): string {
  const taken = new Set(graph.nodes.map((node) => node.fields.stepName))
  let name = title
  for (let n = 2; taken.has(name); n++) name = `${title} ${n}`
  return name
}

/** A step's ways out as its `ways` field keeps them, one `name: title` per line. */
export const waysText = (step: AddonNode): string => (step.ways ?? []).map((way) => `${way.name}: ${way.title}`).join('\n')

/** The fields of a new step that an add-on brings. */
export const addonFields = (addon: Addon, step: AddonNode): WorkflowNode['fields'] => ({
  addon: addon.id,
  addonName: addon.manifest.name,
  node: step.name,
  ...(step.ways === undefined ? {} : { ways: waysText(step) }),
  ...Object.fromEntries(step.fields.flatMap((field) => (field.default === undefined ? [] : [[`with.${field.name}`, field.default]]))),
})

/** A new step with the fields the API requires already filled in. */
export function newNode(kind: WorkflowNodeKind, at: { x: number; y: number }, given: { agentId?: string }): WorkflowNode {
  const fields: WorkflowNode['fields'] =
    kind === 'trigger' ? { triggerType: 'manual' }
      : kind === 'condition' ? { operator: 'contains', value: '' }
        : kind === 'output' ? { target: 'notify' }
          : kind === 'agent' ? { agentId: given.agentId ?? '' }
            : kind === 'code' ? { language: 'python', code: STARTER_CODE, sandboxId: '' }
              : kind === 'http' ? { method: 'GET', url: '' }
                : kind === 'set' ? { values: 'value: {{input}}' }
                  : kind === 'app' ? { app: '', tool: '', args: '{}' }
                  : kind === 'tool' ? { server: '', tool: '', args: '{}' }
                    : kind === 'switch' ? { cases: 'A\nB' }
                      : kind === 'wait' ? { seconds: 60 }
                        : {}
  return { id: newId('n'), kind, at, fields }
}

/** The cases of a switch, one per line, as the API reads them. */
export const switchCases = (node: WorkflowNode): string[] =>
  [...new Set(String(node.fields.cases ?? '').split('\n').map((line) => line.trim()))].filter((line) => line !== '' && line !== 'else' && line !== 'error')

export type ModelMode = 'generate' | 'decide' | 'structured'
export type Choice = { name: string; description: string }
export type SchemaField = { name: string; type: 'string' | 'number' | 'boolean' | 'list'; description: string }

/** The mode of a model step; one with none is a plain call. */
export const nodeMode = (node: WorkflowNode): ModelMode => (node.fields.mode === 'decide' || node.fields.mode === 'structured' ? node.fields.mode : 'generate')

const linesOf = (text: unknown): string[] => String(text ?? '').split('\n').map((line) => line.trim()).filter((line) => line !== '')

/** The choices of a decide step, one `name: description` per line, as the API reads them. */
export function decisionChoices(node: WorkflowNode): Choice[] {
  const seen = new Set<string>()
  const found: Choice[] = []
  for (const line of linesOf(node.fields.choices)) {
    const cut = line.indexOf(':')
    const name = (cut < 0 ? line : line.slice(0, cut)).trim()
    if (name === '' || name === 'else' || name === 'error' || seen.has(name)) continue
    seen.add(name)
    found.push({ name, description: cut < 0 ? '' : line.slice(cut + 1).trim() })
  }
  return found
}

/** The ways out of an add-on's step, as the API reads them. */
export const addonWays = (node: WorkflowNode): Array<{ name: string; title: string }> =>
  linesOf(node.fields.ways).map((line) => {
    const [name = '', ...title] = line.split(':')
    return { name: name.trim(), title: title.join(':').trim() || name.trim() }
  }).filter((way) => way.name !== '' && way.name !== 'else' && way.name !== 'error')

/** What a way out is called on the canvas. */
export const wayTitle = (node: WorkflowNode, way: Branch): string => (node.kind === 'addon' ? addonWays(node).find((one) => one.name === way)?.title : undefined) ?? way

/** The fields a structured step returns, one `name: type: description` per line. */
export function schemaFields(node: WorkflowNode): SchemaField[] {
  const types = ['string', 'number', 'boolean', 'list']
  const seen = new Set<string>()
  const found: SchemaField[] = []
  for (const line of linesOf(node.fields.schema)) {
    const [rawName = '', rawType = '', ...rest] = line.split(':')
    const name = rawName.trim()
    if (name === '' || seen.has(name)) continue
    seen.add(name)
    const type = rawType.trim()
    found.push({ name, type: types.includes(type) ? (type as SchemaField['type']) : 'string', description: rest.join(':').trim() })
  }
  return found
}

/** The ways out of a step other than its error one; `undefined` is the plain way. */
export const ways = (node: WorkflowNode): Array<Branch | undefined> =>
  node.kind === 'condition' ? ['yes', 'no']
    : node.kind === 'switch' ? [...switchCases(node), 'else']
      : node.kind === 'llm' && nodeMode(node) === 'decide' ? [...decisionChoices(node).map((choice) => choice.name), 'else']
        : node.kind === 'addon' && addonWays(node).length > 0 ? addonWays(node).map((way) => way.name)
          : givesOutput(node.kind) ? [undefined] : []

/** Takes a step's new fields, keeping its wires on a renamed case and dropping those with no way left. */
export function edit(graph: WorkflowGraph, next: WorkflowNode): WorkflowGraph {
  const before = graph.nodes.find((node) => node.id === next.id)
  const nodes = graph.nodes.map((node) => (node.id === next.id ? next : node))
  if (!before) return { ...graph, nodes }
  const old = ways(before)
  const now = ways(next)
  const edges = graph.edges.flatMap((wire) => {
    if (wire.from !== next.id) return [wire]
    if (wire.branch === 'error') return next.fields.errorPath === true ? [wire] : []
    if (now.includes(wire.branch)) return [wire]
    const renamed = old.length === now.length ? now[old.indexOf(wire.branch)] : undefined
    return renamed === undefined ? [] : [{ ...wire, branch: renamed }]
  })
  return { ...graph, nodes, edges }
}

export function canConnect(graph: WorkflowGraph, from: string, to: string, branch?: Branch): boolean {
  const source = graph.nodes.find((node) => node.id === from)
  const target = graph.nodes.find((node) => node.id === to)
  if (!source || !target || !takesInput(target.kind)) return false
  if (branch === 'error' ? !canFail(source.kind) : !ways(source).includes(branch)) return false
  if (graph.edges.some((edge) => edge.from === from && edge.to === to && edge.branch === branch)) return false
  // No loops: the target must not already lead back to the source.
  const seen = new Set<string>()
  const open = [to]
  for (let id = open.pop(); id !== undefined; id = open.pop()) {
    if (id === from) return false
    if (seen.has(id)) continue
    seen.add(id)
    open.push(...graph.edges.filter((edge) => edge.from === id).map((edge) => edge.to))
  }
  return true
}

export function connect(graph: WorkflowGraph, from: string, to: string, branch?: Branch): WorkflowGraph {
  if (!canConnect(graph, from, to, branch)) return graph
  return { ...graph, edges: [...graph.edges, { id: newId('e'), from, to, type: 'text', ...(branch ? { branch } : {}) }] }
}

export function remove(graph: WorkflowGraph, nodeIds: readonly string[], edgeIds: readonly string[]): WorkflowGraph {
  const gone = new Set(nodeIds)
  return {
    ...graph,
    nodes: graph.nodes.filter((node) => !gone.has(node.id)),
    edges: graph.edges.filter((edge) => !edgeIds.includes(edge.id) && !gone.has(edge.from) && !gone.has(edge.to)),
  }
}

/** A copy of a step below it, with its own id and name and no wires. */
export function duplicate(graph: WorkflowGraph, nodeId: string): { graph: WorkflowGraph; id: string } {
  const source = graph.nodes.find((node) => node.id === nodeId)
  if (!source) return { graph, id: nodeId }
  const id = newId('n')
  const fields = { ...source.fields }
  if (typeof fields.stepName === 'string' && fields.stepName !== '') {
    const taken = new Set(graph.nodes.map((node) => node.fields.stepName))
    const base = fields.stepName.replace(/ \d+$/, '')
    let n = 2
    while (taken.has(`${base} ${n}`)) n++
    fields.stepName = `${base} ${n}`
  }
  const at = { x: source.at.x, y: source.at.y }
  while (graph.nodes.some((node) => node.at.x === at.x && Math.abs(node.at.y - at.y) < ROW - 20)) at.y += ROW
  return { graph: { ...graph, nodes: [...graph.nodes, { ...source, id, at, fields }] }, id }
}

export const COLUMN = 280
export const ROW = 130

/** Columns by the longest path from a start, left to right; annotations stay where they are. */
export function tidy(graph: WorkflowGraph): WorkflowGraph {
  const depth = new Map<string, number>()
  const depthOf = (id: string): number => {
    const known = depth.get(id)
    if (known !== undefined) return known
    depth.set(id, 0) // Guards a loop; a saved graph has none.
    const value = Math.max(0, ...graph.edges.filter((edge) => edge.to === id).map((edge) => depthOf(edge.from) + 1))
    depth.set(id, value)
    return value
  }
  const rows = new Map<number, number>()
  const order = graph.nodes.filter((node) => !isAnnotation(node.kind)).sort((a, b) => a.at.y - b.at.y)
  const at = new Map(order.map((node) => {
    const column = depthOf(node.id)
    const row = rows.get(column) ?? 0
    rows.set(column, row + 1)
    return [node.id, { x: column * COLUMN, y: row * ROW }]
  }))
  return { ...graph, nodes: graph.nodes.map((node) => ({ ...node, at: at.get(node.id) ?? node.at })) }
}

/** The test files of a trigger; their bytes are kept with the workflow. */
export function testFiles(node: WorkflowNode): WorkflowFile[] {
  try {
    const list = JSON.parse(String(node.fields.testFiles ?? '[]')) as unknown
    return Array.isArray(list) ? (list as WorkflowFile[]) : []
  } catch {
    return []
  }
}

/** What a trigger hands on in a test: its message, or its message and files as the API gives them. */
export const triggerSample = (node: WorkflowNode): string => {
  const text = String(node.fields.testMessage ?? '')
  const files = testFiles(node)
  return files.length === 0 ? text : JSON.stringify({ text, files })
}

/** What pressing Run sends: the first trigger's test data, or nothing. */
export const testMessage = (graph: WorkflowGraph): string | undefined =>
  graph.nodes.map((node) => (node.kind === 'trigger' ? triggerSample(node) : '')).find((text) => text !== '')
