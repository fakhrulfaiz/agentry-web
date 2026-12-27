/** A workflow from top to bottom, for a small screen: steps that can run at the same time are one group. Pure. */
import type { WorkflowGraph, WorkflowNode } from '@/api/types'
import { isAnnotation, NODE_LABEL, wayTitle } from '@/workflows/graph'

export interface ListedStep {
  node: WorkflowNode
  /** What it follows, when that is not simply everything in the group above: `Good week? · yes`, `After Sales`. */
  after?: string
}

const nameOf = (node: WorkflowNode): string => String(node.fields.stepName ?? '') || NODE_LABEL[node.kind]
const WAYS: Record<string, string> = { yes: 'yes', no: 'no', error: 'when it fails', else: 'else' }

/** @returns groups by the longest way from a start; in a group, from the top of the canvas down. Notes are left out. */
export function stepGroups(graph: Pick<WorkflowGraph, 'nodes' | 'edges'>): ListedStep[][] {
  const byId = new Map(graph.nodes.filter((node) => !isAnnotation(node.kind)).map((node) => [node.id, node]))
  const edges = graph.edges.filter((edge) => byId.has(edge.from) && byId.has(edge.to))
  const depth = new Map<string, number>()
  const depthOf = (id: string): number => {
    const known = depth.get(id)
    if (known !== undefined) return known
    depth.set(id, 0) // Guards a loop; a saved graph has none.
    const value = Math.max(0, ...edges.filter((edge) => edge.to === id).map((edge) => depthOf(edge.from) + 1))
    depth.set(id, value)
    return value
  }
  const groups: WorkflowNode[][] = []
  for (const node of [...byId.values()].sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x)) (groups[depthOf(node.id)] ??= []).push(node)
  return groups.map((group, index) => group.map((node) => {
    const into = edges.filter((edge) => edge.to === node.id)
    const above = groups[index - 1] ?? []
    const isPlain = into.every((edge) => edge.branch === undefined) && into.length === above.length && above.every((one) => into.some((edge) => edge.from === one.id))
    if (index === 0 || isPlain) return { node }
    const words = into.map((edge) => {
      const from = byId.get(edge.from)!
      return edge.branch === undefined ? nameOf(from) : `${nameOf(from)} · ${WAYS[edge.branch] ?? wayTitle(from, edge.branch)}`
    })
    return { node, after: into.some((edge) => edge.branch !== undefined) ? words.join(', ') : `After ${words.join(', ')}` }
  }))
}
