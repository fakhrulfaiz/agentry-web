import type { OAITurn } from '@/api/types'
import { editedAppOf, hiddenEditCards, isMiniApp } from '@/chat/mini-app'
import { isPublishSite, publishResultOf } from '@/chat/publish-site'
import type { MessageView } from '@/chat/reducer'

/**
 * A top-level row: one view, or a turn's process rows folded into one summary. A `running` group belongs to a turn
 * still at work (live mode): `current` is the step in progress (or the latest one) and `startedAt` the turn's start
 * in epoch seconds, for the live line.
 */
export type ChatEntry =
  | { type: 'view'; view: MessageView }
  | { type: 'group'; turnId: string; views: MessageView[]; thinking: boolean; commands: number; edits: number; subagents: number; tools: number; steps: number; seconds?: number; running?: boolean; current?: MessageView; startedAt?: number }

const FINISHED = new Set<OAITurn['status']>(['completed', 'failed', 'cancelled'])

/** A finished edit of an app that opens in the canvas: it gets a card, so it stays out of the folded process (unless a card already covers its app). */
const isCardEdit = (v: MessageView): boolean => {
  const app = editedAppOf(v)
  return app !== null && app.kind !== 'app'
}

/** Rows that belong to the process of a turn (everything but the final answer, files, commands, notices, actions and Connect buttons). */
function isProcess(v: MessageView, waiting?: ReadonlySet<string>, hidden?: ReadonlySet<string>): boolean {
  const id = v.id
  // A helper waiting on the user stays visible too.
  if (v.kind === 'subagent' && waiting?.has(v.subagentId)) return false
  // A failed tool call stays visible as its own row; it is never folded away. So does a mini app or a published site (the person is meant to see them). So does a call that carries a
  // Connect button: the user has to act on it, so it must not hide inside a collapsed group.
  return v.kind === 'reasoning' || (v.kind === 'tool' && v.status !== 'failed' && !v.connect && !isMiniApp(v) && !(isCardEdit(v) && !hidden?.has(id)) && !(isPublishSite(v) && publishResultOf(v) !== null)) || v.kind === 'subagent' || (v.kind === 'assistant' && v.text.trim() !== '')
}

const COMMANDS = new Set(['command', 'bash', 'shell', 'sandbox_exec', 'run_code'])
const EDITS = new Set(['write', 'edit', 'multi_edit', 'multiedit', 'apply_patch', 'sandbox_push'])
const toolsOf = (views: MessageView[], names: Set<string>) => views.filter((v) => v.kind === 'tool' && names.has(v.name.toLowerCase())).length

function isRunning(v: MessageView): boolean {
  return (
    ((v.kind === 'assistant' || v.kind === 'reasoning') && v.streaming) ||
    (v.kind === 'tool' && v.status === 'running') ||
    (v.kind === 'subagent' && (v.status === 'running' || v.status === 'in_progress' || (v.steps === undefined && v.endedAt === undefined)))
  )
}

/**
 * Folds each finished turn's reasoning, tool calls and interim assistant text into one group placed where the
 * first of them was; the turn's last assistant text stays outside, after it. A turn that is still open, has a
 * running row, or has a pending action is left as it is, unless `live` is set: then it is folded too, as a
 * `running` group, while actions (approvals, questions), failed tools and the newest assistant text stay outside.
 */
export function groupTurns(items: MessageView[], turnOf: ReadonlyMap<string, string>, turns: OAITurn[], options: { live?: boolean; waitingSubagents?: ReadonlySet<string> } = {}): ChatEntry[] {
  const turnById = new Map(turns.map((t) => [t.id, t]))
  const hiddenEdits = hiddenEditCards(items, turnOf)
  const byTurn = new Map<string, MessageView[]>()
  for (const v of items) {
    const id = turnOf.get(v.id)
    if (id && v.kind !== 'user') byTurn.set(id, [...(byTurn.get(id) ?? []), v])
  }
  const grouped = new Map<string, { views: MessageView[]; first: MessageView; running: boolean }>()
  for (const [id, views] of byTurn) {
    const turn = turnById.get(id)
    if (!turn) continue
    const busy = !FINISHED.has(turn.status) || views.some((v) => isRunning(v) || v.kind === 'action')
    if (busy && !options.live) continue
    const lastAnswer = views.findLast((v) => v.kind === 'assistant' && v.text.trim() !== '')
    const process = views.filter((v) => isProcess(v, options.waitingSubagents, hiddenEdits) && v !== lastAnswer)
    const steps = process.filter((v) => v.kind !== 'assistant')
    // One quick tool call and nothing else is just that line, not a block.
    const single = steps.length === 1 && steps[0]!.kind === 'tool' && process.length === 1
    if (steps.length > 0 && !single && process[0]) grouped.set(id, { views: process, first: process[0], running: busy })
  }
  const out: ChatEntry[] = []
  for (const v of items) {
    // A turn that a helper's report woke can end without a word: an empty reply is not shown.
    if (v.kind === 'assistant' && !v.streaming && v.text.trim() === '') continue
    const id = turnOf.get(v.id)
    const g = id ? grouped.get(id) : undefined
    if (!g || !id || !g.views.includes(v)) {
      out.push({ type: 'view', view: v })
      continue
    }
    if (v !== g.first) continue
    const turn = turnById.get(id)
    const start = turn?.started_at ?? turn?.created_at
    const end = turn?.completed_at
    out.push({
      type: 'group',
      turnId: id,
      views: g.views,
      thinking: g.views.some((x) => x.kind === 'reasoning'),
      commands: toolsOf(g.views, COMMANDS),
      edits: toolsOf(g.views, EDITS),
      subagents: g.views.filter((x) => x.kind === 'subagent').length,
      tools: g.views.filter((x) => x.kind === 'tool' && !COMMANDS.has(x.name) && !EDITS.has(x.name)).length,
      steps: g.views.filter((x) => x.kind !== 'assistant').length,
      ...(typeof start === 'number' && typeof end === 'number' && end >= start ? { seconds: end - start } : {}),
      ...(g.running
        ? { running: true, current: g.views.findLast((x) => isRunning(x)) ?? g.views.findLast((x) => x.kind !== 'assistant'), ...(typeof start === 'number' ? { startedAt: start } : {}) }
        : {}),
    })
  }
  return out
}

/** "2m 5s" / "40s"; under a second is "1s". */
export function formatDuration(seconds: number): string {
  const s = Math.max(1, Math.round(seconds))
  const m = Math.floor(s / 60)
  return m === 0 ? `${s}s` : `${m}m${s % 60 ? ` ${s % 60}s` : ''}`
}

/** Where the picture of a turn's subagents goes: before the first thing the turn did. Turns by the index of that entry. */
export function teamPlaces<T extends { id: string }>(entries: readonly ChatEntry[], turnOf: ReadonlyMap<string, string>, turns: readonly T[]): Map<number, T> {
  const byId = new Map(turns.map((turn) => [turn.id, turn]))
  const places = new Map<number, T>()
  const placed = new Set<string>()
  for (const [index, entry] of entries.entries()) {
    if (entry.type === 'view' && entry.view.kind === 'user') continue
    // A run without a turn of the chat's agent (its brain, `@Claude Code`) is a turn of its own there.
    const own = entry.type === 'view' && entry.view.kind === 'subagent' ? `turn_${entry.view.subagentId}` : undefined
    const id = own !== undefined && byId.has(own) ? own : entry.type === 'group' ? entry.turnId : turnOf.get(entry.view.id)
    const turn = id === undefined ? undefined : byId.get(id)
    if (turn === undefined || placed.has(turn.id)) continue
    placed.add(turn.id)
    places.set(index, turn)
  }
  return places
}
