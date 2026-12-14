/**
 * Pure editing of a workflow graph. The rules mirror the API's save check (`graph.ts` there), so
 * the editor never builds something the save would refuse.
 */
import type { WorkflowGraph, WorkflowNode, WorkflowNodeKind } from '@/api/types'

export type Branch = 'yes' | 'no'

export const NODE_LABEL: Record<WorkflowNodeKind, string> = {
  trigger: 'Trigger', prompt: 'Text input', agent: 'Agent', llm: 'Model', code: 'Code', http: 'HTTP request', condition: 'Condition',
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

export const takesInput = (kind: WorkflowNodeKind): boolean => ['agent', 'llm', 'code', 'http', 'condition', 'approval', 'output'].includes(kind)
export const givesOutput = (kind: WorkflowNodeKind): boolean => ['trigger', 'prompt', 'agent', 'llm', 'code', 'http', 'condition', 'approval'].includes(kind)
export const isAnnotation = (kind: WorkflowNodeKind): boolean => kind === 'text' || kind === 'note' || kind === 'shape'

const newId = (prefix: string): string => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`

const STARTER_CODE = 'import sys\n\ntext = sys.stdin.read()\nprint(text)\n'

/** A name no other step has, so `{{name}}` points at one step. */
export function stepName(graph: WorkflowGraph, kind: WorkflowNodeKind): string {
  const taken = new Set(graph.nodes.map((node) => node.fields.stepName))
  let name = NODE_LABEL[kind]
  for (let n = 2; taken.has(name); n++) name = `${NODE_LABEL[kind]} ${n}`
  return name
}

/** A new step with the fields the API requires already filled in. */
export function newNode(kind: WorkflowNodeKind, at: { x: number; y: number }, given: { agentId?: string }): WorkflowNode {
  const fields: WorkflowNode['fields'] =
    kind === 'trigger' ? { triggerType: 'manual' }
      : kind === 'condition' ? { operator: 'contains', value: '' }
        : kind === 'output' ? { target: 'notify' }
          : kind === 'agent' ? { agentId: given.agentId ?? '' }
            : kind === 'code' ? { language: 'python', code: STARTER_CODE, sandboxId: '' }
              : kind === 'http' ? { method: 'GET', url: '' }
            : {}
  return { id: newId('n'), kind, at, fields }
}

export function canConnect(graph: WorkflowGraph, from: string, to: string, branch?: Branch): boolean {
  const source = graph.nodes.find((node) => node.id === from)
  const target = graph.nodes.find((node) => node.id === to)
  if (!source || !target || !givesOutput(source.kind) || !takesInput(target.kind)) return false
  if ((source.kind === 'condition') !== (branch !== undefined)) return false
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
