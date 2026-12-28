import type { OAITurn } from '@/api/types'
import { brainAppId, editedAppOf, hiddenEditCards, isMiniApp } from '@/chat/mini-app'
import { isPublishSite, publishResultOf } from '@/chat/publish-site'
import type { MessageView } from '@/chat/reducer'

/**
 * A top-level row: one view, or a stretch of a turn's work (the steps between two things it said) folded into one
 * summary. A `running` group belongs to a turn still at work (live mode): `current` is the step in progress (or the latest one) and `startedAt` the turn's start
 * in epoch seconds, for the live line.
 */
export type ChatEntry =
  | { type: 'view'; view: MessageView }
  | { type: 'group'; /** Its first row's id. */ id: string; turnId: string; views: MessageView[]; steps: number; /** The turn's time, when this is all of its work. */ seconds?: number; running?: boolean; current?: MessageView; startedAt?: number; /** What the agent does now, when that is not one of the steps. */ now?: string }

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
  // A mini app or a published site stays its own row (the person is meant to see them). So does a call that carries a Connect button: the user has to act on it. A failed call
  // is folded with the others, and the line counts it.
  return v.kind === 'reasoning' || (v.kind === 'tool' && !v.connect && !isMiniApp(v) && brainAppId(v) === undefined && !(isCardEdit(v) && !hidden?.has(id)) && !(isPublishSite(v) && publishResultOf(v) !== null)) || v.kind === 'subagent'
}

function isRunning(v: MessageView): boolean {
  return (
    ((v.kind === 'assistant' || v.kind === 'reasoning') && v.streaming) ||
    (v.kind === 'tool' && v.status === 'running') ||
    (v.kind === 'subagent' && (v.status === 'running' || v.status === 'in_progress' || (v.steps === undefined && v.endedAt === undefined)))
  )
}

/**
 * Folds the steps of a turn (reasoning, tool calls, subagents) into a group for each stretch between two things the
 * person is meant to see: what the agent said, an app, an approval. A turn that is still at work is left
 * as it is, unless `live` is set: then its steps are folded too, and its newest stretch is the `running` group.
 */
export function groupTurns(items: MessageView[], turnOf: ReadonlyMap<string, string>, turns: OAITurn[], options: { live?: boolean; waitingSubagents?: ReadonlySet<string> } = {}): ChatEntry[] {
  const turnById = new Map(turns.map((t) => [t.id, t]))
  const hiddenEdits = hiddenEditCards(items, turnOf)
  const busy = new Set<string>()
  for (const v of items) {
    const id = turnOf.get(v.id)
    if (id !== undefined && v.kind !== 'user' && (isRunning(v) || v.kind === 'action')) busy.add(id)
  }
  const isBusy = (turn: OAITurn) => busy.has(turn.id) || !FINISHED.has(turn.status)
  const rows: (MessageView | { turn: OAITurn; views: MessageView[] })[] = []
  /** The stretch each turn is in; steps of two turns can come between each other. */
  const open = new Map<string, MessageView[]>()
  for (const v of items) {
    // A turn that a helper's report woke can end without a word: an empty reply is not shown.
    if (v.kind === 'assistant' && v.text.trim() === '') {
      if (v.streaming) rows.push(v)
      continue
    }
    const id = turnOf.get(v.id)
    const turn = id === undefined ? undefined : turnById.get(id)
    if (turn === undefined || v.kind === 'user' || (isBusy(turn) && !options.live) || !isProcess(v, options.waitingSubagents, hiddenEdits)) {
      if (id !== undefined && v.kind !== 'user') open.delete(id)
      rows.push(v)
      continue
    }
    const views = open.get(turn.id)
    if (views !== undefined) {
      views.push(v)
      continue
    }
    const started = [v]
    open.set(turn.id, started)
    rows.push({ turn, views: started })
  }
  const stretches = new Map<string, number>()
  for (const row of rows) if ('views' in row) stretches.set(row.turn.id, (stretches.get(row.turn.id) ?? 0) + 1)
  return rows.flatMap((row): ChatEntry[] => {
    if (!('views' in row)) return [{ type: 'view', view: row }]
    const { turn, views } = row
    const running = isBusy(turn) && (open.get(turn.id) === views || views.some(isRunning))
    const start = turn.started_at ?? turn.created_at
    const end = turn.completed_at
    return [{
      type: 'group',
      id: views[0]!.id,
      turnId: turn.id,
      views,
      steps: views.length,
      ...(stretches.get(turn.id) === 1 && typeof start === 'number' && typeof end === 'number' && end >= start ? { seconds: end - start } : {}),
      ...(running ? { running: true, current: views.findLast((x) => isRunning(x)) ?? views.at(-1)!, ...(typeof start === 'number' ? { startedAt: start } : {}) } : {}),
    }]
  })
}

/** Whether nothing on the screen moves although the turn goes on: the agent thinks after what it said or did last. */
export function isQuiet(entries: readonly ChatEntry[]): boolean {
  const last = entries.at(-1)
  if (last === undefined || (last.type === 'group' ? last.running : last.view.kind === 'action' || isRunning(last.view))) return false
  return !entries.some((entry) => entry.type === 'view' && entry.view.kind === 'action')
}

/**
 * One sign of work at a time, where the work is. An agent that tells what it does before it is a step (Claude Code) says so in the line of its running steps;
 * once it writes, those steps are over. `hasLine`: whether the loading line at the end is still needed.
 */
export function whileWriting(entries: ChatEntry[], writing: { text: string } | undefined, label: string): { entries: ChatEntry[]; hasLine: boolean } {
  const last = entries.at(-1)
  if (writing === undefined || last?.type !== 'group' || !last.running) return { entries, hasLine: true }
  const isStepRunning = last.views.some(isRunning)
  if (writing.text === '') return { entries: isStepRunning ? entries : [...entries.slice(0, -1), { ...last, now: label }], hasLine: false }
  if (isStepRunning) return { entries, hasLine: false }
  const { running: _running, current: _current, startedAt: _startedAt, ...over } = last
  return { entries: [...entries.slice(0, -1), over], hasLine: true }
}

/** An agent of Agent dock tells its steps as thoughts, each on a line that begins with this; the newest one is what it does now. */
const TOLD = /^▸ (.+?)( done)?( · \d+s)?$/

export function stepTold(text: string): string | undefined {
  return TOLD.exec(text.slice(text.lastIndexOf('\n') + 1))?.[1]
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
