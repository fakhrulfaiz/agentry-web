/**
 * The agent's current to-do list, from the stream's tool items. DSH's
 * `todo_write` tool replaces the whole list on every call (`{ todos: [{ content,
 * status }] }`), so the latest call is the current list. The tool's output
 * echoes the validated list; it wins over the arguments when present.
 */
import type { MessageView } from './reducer'

export type TodoStatus = 'pending' | 'in_progress' | 'completed'
export interface Todo {
  content: string
  status: TodoStatus
}

const STATUSES = new Set<string>(['pending', 'in_progress', 'completed'])

function parse(value: unknown): Todo[] | null {
  let v = value
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v)
    } catch {
      return null
    }
  }
  // Codex names the same list `plan` and an entry's text `step`.
  const list = v && typeof v === 'object' ? ('todos' in v ? v.todos : 'plan' in v ? v.plan : null) : null
  if (!Array.isArray(list)) return null
  return list.flatMap((t): Todo[] => {
    const o = t as { content?: unknown; step?: unknown; status?: unknown } | null
    const content = o?.content ?? o?.step
    return o && typeof content === 'string' && typeof o.status === 'string' && STATUSES.has(o.status) ? [{ content, status: o.status as TodoStatus }] : []
  })
}

/** @returns the list one call was made with; empty when it has none. */
export function listOf(args: unknown): Todo[] {
  return parse(args) ?? []
}

/** Claude Code keeps its list with one call for each change: `TaskCreate {subject}`, answered with "Task #3 created…", and `TaskUpdate {taskId, status}`. */
function fromTaskCalls(items: MessageView[]): Todo[] {
  const list = new Map<string, Todo>()
  for (const v of items) {
    if (v.kind !== 'tool' || (v.name !== 'TaskCreate' && v.name !== 'TaskUpdate')) continue
    const args = objectOf(v.args)
    if (v.name === 'TaskCreate') {
      const id = /#(\d+)/u.exec(typeof v.output === 'string' ? v.output : '')?.[1] ?? String(list.size + 1)
      if (typeof args['subject'] === 'string') list.set(id, { content: args['subject'], status: 'pending' })
      continue
    }
    const id = String(args['taskId'])
    const known = list.get(id)
    if (known === undefined) continue
    if (args['status'] === 'deleted') list.delete(id)
    else list.set(id, { content: typeof args['subject'] === 'string' ? args['subject'] : known.content, status: typeof args['status'] === 'string' && STATUSES.has(args['status']) ? args['status'] as TodoStatus : known.status })
  }
  return [...list.values()]
}

function objectOf(value: unknown): Record<string, unknown> {
  let v = value
  if (typeof v === 'string') try { v = JSON.parse(v) } catch { return {} }
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {}
}

/** @returns the list from the latest `todo_write` call in `items` (empty when there is none). */
export function deriveTodos(items: MessageView[]): Todo[] {
  for (let i = items.length - 1; i >= 0; i--) {
    const v = items[i]
    if (v.kind !== 'tool' || !/(^|[._])(todo_write|TodoWrite|update_plan)$/.test(v.name)) continue
    const list = (v.status === 'done' ? parse(v.output) : null) ?? parse(v.args)
    if (list) return list
  }
  return fromTaskCalls(items)
}

/** `done/total`, or null for an empty list. */
export function todoCount(todos: Todo[]): string | null {
  return todos.length === 0 ? null : `${String(todos.filter((t) => t.status === 'completed').length)}/${String(todos.length)}`
}
