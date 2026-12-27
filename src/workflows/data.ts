/**
 * The data a step can use: which steps come before it, the fields of their results, and a preview of
 * a filled box. `fill` mirrors the API's (`refs.ts` there).
 */
import type { WorkflowGraph, WorkflowNode } from '@/api/types'
import { isAnnotation } from '@/workflows/graph'

const MAX_DEPTH = 4
const MAX_CHILDREN = 20

/** Every step whose result `nodeId` can name, furthest first. */
export function upstream(graph: WorkflowGraph, nodeId: string): WorkflowNode[] {
  const seen = new Set<string>()
  const order: string[] = []
  const visit = (id: string) => {
    for (const edge of graph.edges.filter((e) => e.to === id)) {
      if (seen.has(edge.from)) continue
      seen.add(edge.from)
      visit(edge.from)
      order.push(edge.from)
    }
  }
  visit(nodeId)
  return order.flatMap((id) => graph.nodes.filter((n) => n.id === id && !isAnnotation(n.kind)))
}

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}
const textOf = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) ?? '')

/** A value as a person reads it under a box: files by their names, the rest as it is. */
export function inWords(value: string): string {
  const read = parsed(value)
  const list = Array.isArray(read) ? read : [read]
  const isFile = (one: unknown): one is { name: string } => typeof one === 'object' && one !== null && 'file' in one && 'media_type' in one && typeof (one as { name?: unknown }).name === 'string'
  return list.length > 0 && list.every(isFile) ? list.map((file) => file.name).join(', ') : value
}

export interface DataRow {
  depth: number
  /** The key shown, the step's name at the top. */
  label: string
  reference: string
  value: string
}

/** A step's result as rows: the whole of it, then each field of its JSON. */
export function rows(name: string, output: string): DataRow[] {
  const list: DataRow[] = []
  const add = (value: unknown, path: string, label: string, depth: number) => {
    list.push({ depth, label, reference: `{{${path}}}`, value: textOf(value) })
    if (depth >= MAX_DEPTH || typeof value !== 'object' || value === null) return
    for (const [key, child] of Object.entries(value).slice(0, MAX_CHILDREN)) add(child, `${path}.${key}`, key, depth + 1)
  }
  add(parsed(output), name, name, 0)
  if (list[0]) list[0].value = output
  return list
}

export function fill(template: string, { input, byName }: { input: string; byName: ReadonlyMap<string, string> }): string {
  const find = (name: string) => (name === 'input' ? input : byName.get(name))
  return template.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (whole, reference: string) => {
    const direct = find(reference)
    if (direct !== undefined) return direct
    for (let at = reference.lastIndexOf('.'); at > 0; at = reference.lastIndexOf('.', at - 1)) {
      const output = find(reference.slice(0, at))
      if (output === undefined) continue
      let value = parsed(output)
      for (const key of reference.slice(at + 1).split('.')) {
        if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) return ''
        value = (value as Record<string, unknown>)[key]
      }
      return textOf(value)
    }
    return whole
  })
}
