/**
 * Conversation reducer: folds Agentry wire events and saved items into the
 * views the chat renders. Pure functions; every update returns a new state and
 * never mutates the previous one.
 *
 * Event ids: an event with an SSE `id` is durable. It is applied once (ids
 * already in `seen`, or at or before `lastEventId`, are ignored) and moves
 * `lastEventId`. Ids are `<n>` or `<n>.<sub>` (an item frame numbered after
 * frame `n`) and compare as (`n`, `sub`) pairs, so `12.10` follows `12.9`. An event without an `id` is ephemeral (status
 * snapshots, approval overlays, dispatch errors): it is always applied and
 * never enters `seen` or moves `lastEventId`.
 *
 * History then replay (ruling R14): the hook folds `GET /items` first and then
 * replays the stream from `Last-Event-ID: 0`. Item ids are deterministic and
 * shared by `/items` and the stream, so every view is upserted by id: a
 * replayed event for a view the items already created updates it in place.
 * A finished assistant message ignores replayed `item.added` and deltas, so its
 * text is never doubled.
 *
 * Order: each view remembers its turn (`turnOf`). A new view is inserted after
 * the last view of the same turn, so a replayed notice or delegation card for
 * an old turn lands inside that turn, not at the bottom. Views without a turn
 * are appended.
 *
 * What the backend streams (since 2026-11-26): status, turn and
 * assistant-message frames, plus an item frame for every other saved item
 * (user messages, reasoning before its step's message, tool calls as
 * `item.added`, outputs as `item.done`). Item frames also upsert `log`, so the
 * trajectory follows the stream without re-reading `GET /items`. Message text
 * is the answer only (the backend no longer repeats the step's reasoning in
 * front of it). Older recordings (`tests/fixtures/live/*.json`) carry the
 * assistant frames only; their items still come from `GET /items`.
 *
 * Streaming: an assistant message streams from its first delta until its turn
 * ends. A reasoning view streams ("Thinking…") only while it is the current
 * step of an open turn: as soon as any later view of the same turn exists
 * (other than its own step's message while that has no text of its own), it
 * collapses to its summary (`settleReasoning`).
 *
 * Subagents: the hook reads `GET .../subagents` and each child's turns and
 * items on open and on every reconnect, and the parent stream carries live
 * `agent.session.subagent.*` events (created, updated with the child's turn,
 * item added/done, closed; never replayed) that update the same runs.
 * `applySubagents` makes one card per child, right after the `subagent` call
 * whose output names it ("started subagent <id>"), named by that call's
 * `description`, with its `prompt` and the model it ran (the resource's
 * `model`, else the call's `model` argument).
 *
 * Turns, the log and subagent runs (for the trajectory): `turns` holds each top-level turn record,
 * from the stream's turn frames and `GET .../turns` (`applyTurns`); a finished
 * turn never goes back to running when its `created` frame is replayed. `log`
 * is the latest `GET .../items` list, with streamed items upserted by id;
 * `subagents` the latest subagent runs with their turns and items.
 *
 * Tool calls: the backend leaves a `function_call` `in_progress` until its
 * output item arrives. A call still without output when its turn has ended is
 * shown done (or failed, when the turn failed), so it never keeps spinning; an
 * output that arrives later still fills it in.
 *
 * Live calls: `tool_call.delta` events (live only) collect the arguments of a
 * call being written in `liveCalls`, not in `items` (the text before the call
 * arrives later and must stay above it). The call's item, or the turn's end,
 * removes it. A gap in the offsets marks it `broken`: no more text is taken.
 *
 * Taken back: after a rewind the items, turns and helpers it took are left out
 * of `items`, `log`, `turns` and `subagents`, so every panel follows. Their
 * items stay in `taken` for the folded line.
 *
 * Required actions: durable status frames own `function_call` and
 * `environment_connection` actions. Approval and question actions only ever
 * travel on ephemeral frames (backend Task 6, provisional), so only an
 * ephemeral status frame adds or removes them; a replayed durable frame never
 * drops an approval that the session snapshot reported. Action views are kept
 * at the end of `items`.
 */
import type { AutoAllowed, ConnectRequest, OAIOutputImagePart } from '@/api/types'
import type { UserFile } from './attachments'
import { splitTaken, type TakenGroup } from './taken'
import { delegationAsk, helperReport, isOwnHelper } from './delegation'
import type {
  OAIRequiredAction,
  OAISessionEvent,
  OAISessionItem,
  OAISessionStatusEvent,
  OAIJob,
  OAISubagent,
  CodingFailure,
  CodingRunStatus,
  RunUsage,
  PlanWindow,
  ChangedFile,
  OAITurn,
  SessionStatus,
  StoredSessionItem,
  ToolCallStatus,
} from '@/api/types'

export type MessageView =
  | { kind: 'user'; id: string; text: string; files?: UserFile[] }
  | { kind: 'assistant'; id: string; text: string; streaming: boolean }
  | { kind: 'reasoning'; id: string; text: string; streaming: boolean }
  | { kind: 'tool'; id: string; callId: string; name: string; args: unknown; status: 'running' | 'done' | 'failed'; output?: unknown; connect?: ConnectRequest; images?: OAIOutputImagePart[]; /** Allowed without asking (live only). */ autoAllowed?: AutoAllowed }
  | {
    kind: 'subagent'
    id: string
    /** The parent session (the one whose `/subagents/{subagentId}` routes hold the child). */
    sessionId: string
    subagentId: string
    name: string
    /** What the subagent was asked: the delegating call's `prompt`. */
    prompt?: string
    /** The model it ran: the subagent resource's `model`, else the call's `model` argument. */
    model?: string
    /** External helper provider (`claude-code`), when this card is not a Host child session. */
    provider?: string
    /** CLI session id a completed helper can resume with `claude --resume`. */
    transcriptId?: string
    status: string
    /** Unix seconds. */
    startedAt?: number
    endedAt?: number
    /** Coding runs: the run's own status word, why it did not complete, usage, plan windows and changed files. */
    runStatus?: CodingRunStatus
    failure?: CodingFailure | null
    usage?: RunUsage | null
    plan?: PlanWindow[]
    changes?: ChangedFile[]
    /** Web pages (HTML files) the run wrote. */
    pages?: string[]
    /** The task as given, when the call or a direct send carries it (cards of `delegate` and coding runs show its first line). */
    titled?: boolean
    /** The run was sent straight to the tool with `@`: no call of the model started it. */
    direct?: boolean
    /** The agent is the chat's brain: the run is the chat's own reply, not work handed over. */
    brain?: boolean
    /** A helper that the chat's brain started itself (Claude Code's `Agent`): its steps and report. It is no session of its own, so nothing is read for it. */
    steps?: StoredSessionItem[]
  }
  | { kind: 'action'; id: string; action: OAIRequiredAction }
  | { kind: 'command'; id: string; name: string; args?: string; ok: boolean; text?: string }
  | { kind: 'notice'; id: string; level: 'failed' | 'interrupted' | 'cancelled'; message: string }

/** A tool call whose arguments are still being written by the model. */
export interface LiveCall {
  callId: string
  name: string
  /** The raw JSON argument text so far. */
  args: string
  /** A piece was missed: the text cannot be trusted past `args`. */
  broken: boolean
}

/** A skill or note the agent proposed (or saved) after a turn: live only, shown once under the reply. */
export interface LearningNotice {
  id: string
  agentId: string
  kind: 'skill' | 'note'
  name?: string
  preview: string
  status: 'pending_review' | 'active'
}

export interface ConversationState {
  sessionId: string
  status: SessionStatus
  items: MessageView[]
  liveCalls: LiveCall[]
  /** What the agent writes or does now, before that is an item (live `writing` events). */
  writing?: Writing | undefined
  lastEventId: string | null
  seen: ReadonlySet<string>
  /** View id → turn id, for chronological insertion. */
  turnOf: ReadonlyMap<string, string>
  /** The open top-level turn, if any. */
  openTurn: string | null
  /** Top-level turn records, oldest first. */
  turns: OAITurn[]
  /** The saved-items list (`GET .../items`, then streamed items upserted by id), without what was taken back. */
  log: StoredSessionItem[]
  /** What rewinds took back, by where it was. */
  taken: TakenGroup<StoredSessionItem>[]
  /** Ids of taken-back items and turns: a replayed frame never brings one back. */
  takenIds: ReadonlySet<string>
  /** The latest subagent runs as read (for the trajectory). */
  subagents: SubagentActivity[]
  /** Background jobs (`GET .../jobs`, then `agent.session.job.*` events), oldest first. */
  jobs: OAIJob[]
  /** Learning proposals announced on the stream (not replayed), oldest first. */
  learning: LearningNotice[]
  /** Call id → who allowed it without asking (live `approval.auto` events; kept for cards that show later). */
  autoAllowed: ReadonlyMap<string, AutoAllowed>
}

/** `doing`: what it does that is not a step yet. */
export interface Writing { text: string; doing?: { kind: 'thinking'; /** The newest line of the thought. */ line?: string } | { kind: 'tool'; name: string } }

type ToolView = Extract<MessageView, { kind: 'tool' }>
type ActionView = Extract<MessageView, { kind: 'action' }>
type UserView = Extract<MessageView, { kind: 'user' }>
type AssistantView = Extract<MessageView, { kind: 'assistant' }>
type SubagentView = Extract<MessageView, { kind: 'subagent' }>

/** One subagent with its turns (and its items, once read), as the hook reads them. */
export interface SubagentActivity {
  subagent: OAISubagent
  turns: OAITurn[]
  items?: StoredSessionItem[]
}

export const LOCAL_PREFIX = 'local:'

export function initialState(sessionId: string): ConversationState {
  return { sessionId, status: 'idle', items: [], liveCalls: [], lastEventId: null, seen: new Set(), turnOf: new Map(), openTurn: null, turns: [], log: [], taken: [], takenIds: new Set(), subagents: [], jobs: [], learning: [], autoAllowed: new Map() }
}

/**
 * Folds saved items (`GET .../items`, oldest first; the whole list, or the
 * part saved so far). Subagent items are skipped; event ids are untouched.
 * Afterwards the views follow the log order (see `inLogOrder`).
 */
export function applyItems(s: ConversationState, items: StoredSessionItem[]): ConversationState {
  const split = splitTaken(items)
  const gone = new Set(split.taken.flatMap((group) => group.items.map((item) => item.id)))
  let next: ConversationState = drop({ ...s, log: split.live, taken: split.taken }, gone)
  const top = split.live.filter((item) => !item.subagent_id)
  for (const item of top) next = applyItem(next, item, true)
  return settleReasoning(actionsLast(inLogOrder(next, top)))
}

/** Upserts top-level turn records (`GET .../turns`); subagent turns are skipped. */
export function applyTurns(s: ConversationState, turns: OAITurn[]): ConversationState {
  let next = s
  for (const turn of turns) next = upsertTurn(next, turn)
  // A run sent straight to a tool sits by the time of the turns; their times are known now.
  return next.subagents.some((r) => r.subagent.direct === true) ? inLogOrder(next, next.log) : next
}

const TERMINAL_TURN = new Set<OAITurn['status']>(['completed', 'failed', 'cancelled'])

/**
 * Upserts one top-level turn record; a finished record is never replaced by an
 * unfinished one. A finished turn settles its tool calls that have no output.
 */
function upsertTurn(s: ConversationState, turn: OAITurn): ConversationState {
  if (turn.subagent_id) return s
  if (turn.taken_back || s.takenIds.has(turn.id)) return drop(s, new Set([turn.id]))
  const index = s.turns.findIndex((t) => t.id === turn.id)
  const current = index === -1 ? undefined : s.turns[index]
  if (current && TERMINAL_TURN.has(current.status) && !TERMINAL_TURN.has(turn.status)) return s
  const turns = index === -1 ? [...s.turns, turn] : s.turns.with(index, turn)
  const next = { ...s, turns }
  if (!TERMINAL_TURN.has(turn.status)) return next
  const ended = endedToolStatus(turn.status)
  let changed = false
  const items = next.items.map((v) => {
    if (v.kind === 'subagent' && v.steps !== undefined && v.status === 'in_progress' && next.turnOf.get(v.id) === turn.id) {
      changed = true
      return { ...v, status: 'cancelled', endedAt: turn.completed_at ?? undefined }
    }
    if (v.kind !== 'tool' || v.status !== 'running' || v.output !== undefined || next.turnOf.get(v.id) !== turn.id) return v
    changed = true
    return { ...v, status: ended }
  })
  return changed ? { ...next, items } : next
}

function endedToolStatus(status: OAITurn['status']): ToolView['status'] {
  return status === 'failed' ? 'failed' : 'done'
}

const isOver = (status: string | undefined) => status !== undefined && status !== 'in_progress' && status !== 'queued'

/** Two lists of the same things: the read's order, then what only the live events had; of two versions the finished one. */
function mergeById<T extends { id?: string; status?: string }>(read: readonly T[], live: readonly T[]): T[] {
  const known = new Map(live.map((one) => [one.id, one]))
  const ids = new Set(read.map((one) => one.id))
  return [...read.map((one) => { const other = known.get(one.id); return other !== undefined && isOver(other.status) && !isOver(one.status) ? other : one }), ...live.filter((one) => !ids.has(one.id))]
}

/**
 * Subagents as read from the API, put together with what live events said meanwhile: a read takes a moment, so a subagent
 * or a step that is newer than it stays.
 */
export function mergeSubagents(s: ConversationState, read: SubagentActivity[]): ConversationState {
  const live = new Map(s.subagents.map((run) => [run.subagent.id, run]))
  const ids = new Set(read.map((run) => run.subagent.id))
  const merged = read.map((run): SubagentActivity => {
    const other = live.get(run.subagent.id)
    if (other === undefined) return run
    const items = run.items === undefined || other.items === undefined ? (run.items ?? other.items) : mergeById(run.items, other.items)
    return { subagent: other.subagent.status === 'closed' ? other.subagent : run.subagent, turns: mergeById(run.turns, other.turns), ...(items === undefined ? {} : { items }) }
  })
  return applySubagents(s, [...merged, ...s.subagents.filter((run) => !ids.has(run.subagent.id))])
}

/** Leaves out everything of these ids (items and turns) that is shown. */
function drop(s: ConversationState, ids: ReadonlySet<string>): ConversationState {
  if (ids.size === 0) return s
  const takenIds = new Set([...s.takenIds, ...ids])
  const items = s.items.filter((v) => !takenIds.has(v.id) && !takenIds.has(s.turnOf.get(v.id) ?? ''))
  const turns = s.turns.filter((turn) => !takenIds.has(turn.id))
  return { ...s, takenIds, items, turns, openTurn: s.openTurn !== null && takenIds.has(s.openTurn) ? null : s.openTurn }
}

/** A rewind: the items it names move from the log to `taken`. */
function rewound(s: ConversationState, itemIds: readonly string[], turnIds: readonly string[]): ConversationState {
  const ids = new Set(itemIds)
  // The log and the earlier stretches put back in order, then split again.
  const all: StoredSessionItem[] = []
  const under = (after: string | null): void => {
    for (const item of s.taken.filter((group) => group.after === after).flatMap((group) => group.items)) all.push(item)
  }
  under(null)
  for (const item of s.log) {
    all.push(ids.has(item.id) ? { ...item, taken_back: true } : item)
    under(item.id)
  }
  const split = splitTaken(all)
  const next = drop({ ...s, log: split.live, taken: split.taken }, new Set([...itemIds, ...turnIds]))
  const runs = next.subagents.filter((run) => isTakenRun(split.taken, run.subagent)).map((run) => run.subagent.id)
  const hidden = new Set(runs.map(directUserId))
  return {
    ...next,
    items: next.items.filter((v) => !hidden.has(v.id) && !(v.kind === 'subagent' && runs.includes(v.subagentId))),
    subagents: next.subagents.filter((run) => !runs.includes(run.subagent.id)),
  }
}

/** A helper or run that a taken-back answer started. */
function isTakenRun(taken: ConversationState['taken'], subagent: OAISubagent): boolean {
  return taken.some(({ items }) => {
    if (items.some((item) => item.type === 'function_call_output' && item.output.includes(subagent.id))) return true
    if (subagent.direct !== true) return false
    // Sent straight to a tool, so no call names it: it goes by when it was made.
    const times = items.flatMap((item) => ('timing' in item && item.timing?.completed_at_ms !== undefined ? [item.timing.completed_at_ms / 1000] : []))
    return subagent.created_at >= Math.floor(Math.min(...times)) && subagent.created_at <= Math.max(...times)
  })
}

/** Upserts one card per subagent with its live status and timing. */
export function applySubagents(s: ConversationState, read: SubagentActivity[]): ConversationState {
  const children = read.filter((run) => !isTakenRun(s.taken, run.subagent))
  let next: ConversationState = { ...s, subagents: children }
  for (const { subagent, turns } of children) {
    const last = turns.at(-1)
    const status = runStatusOf(subagent) ?? last?.status ?? (subagent.status === 'closed' ? 'completed' : 'queued')
    const terminal = status === 'completed' || status === 'failed' || status === 'cancelled'
    const endedAt = terminal ? (last?.completed_at ?? subagent.closed_at ?? undefined) : undefined
    next = placeSubagentView(next, subagent.id, {
      ...(subagent.task === undefined ? {} : { task: subagent.task }),
      status,
      startedAt: turns[0]?.started_at ?? turns[0]?.created_at ?? subagent.created_at,
      endedAt: endedAt ?? undefined,
      model: subagent.model ?? undefined,
      // An external helper (Claude Code) has no child session; its resource carries the name to show.
      name: subagent.name,
      provider: subagent.provider,
      transcriptId: subagent.transcript_id,
      extra: runExtras(subagent),
    })
    // A run the user sent with `@` shows their message right before its card, once, whatever the order the reads came in.
    if (subagent.direct === true && subagent.task !== undefined) {
      // To the brain the person wrote a plain message, so it reads as one.
      next = place(next, { kind: 'user', id: directUserId(subagent.id), text: subagent.brain === true ? subagent.task : `@${subagent.name ?? subagent.provider ?? 'tool'} ${subagent.task}` }, undefined)
    }
  }
  return actionsLast(inLogOrder(next, next.log))
}

/**
 * Sorts the views by the item log. A view backed by an item takes its log
 * position. Any other view (notice, delegation card, optimistic user message)
 * stays right after the view before it, except a subagent card (right after
 * the call that started it), and an assistant message the log does not have
 * yet (still streaming) or a turn's notice, which stay at the end of its turn.
 */
function inLogOrder(s: ConversationState, items: StoredSessionItem[]): ConversationState {
  const order = new Map<string, number>()
  const turnEnd = new Map<string, number>()
  items.forEach((item, i) => {
    if (item.type !== 'function_call_output') order.set(item.id, i)
    if (item.turn_id) turnEnd.set(item.turn_id, i)
  })
  let anchor = -1
  // A run the user sent straight to a tool has no log item: it sits after the last item of the turns made before it.
  // Several in one place keep their own order, each message with its card.
  const spawnOf = (id: string) => s.items.find((v) => v.kind === 'tool' && typeof v.output === 'string' && v.output.includes(id))
  const directs = s.subagents
    .map((r) => r.subagent)
    .filter((a) => a.direct === true || (a.run_status !== undefined && spawnOf(a.id) === undefined))
    .sort((a, b) => a.created_at - b.created_at)
  const turnMade = new Map(s.turns.map((t) => [t.id, t.created_at]))
  const afterLog = (created: number): number => items.reduce((last, item, i) => (item.turn_id && (turnMade.get(item.turn_id) ?? Infinity) <= created ? i : last), -1)
  const directKey = new Map(directs.map((a, rank) => [a.id, afterLog(a.created_at) + (rank + 1) * 1e-5]))
  const keyed = s.items.map((view, index) => {
    let key = order.get(view.id)
    if (key === undefined && view.kind === 'user' && view.id.startsWith('direct:')) {
      key = directKey.get(view.id.slice('direct:'.length))
    }
    if (key === undefined && view.kind === 'subagent' && directKey.has(view.subagentId)) key = directKey.get(view.subagentId)! + 1e-6
    if (key === undefined && view.kind === 'subagent') {
      // Right after the call that started it.
      const spawn = spawnOf(view.subagentId)
      const at = spawn ? order.get(spawn.id) : undefined
      if (at !== undefined) key = at + 1e-6
    }
    if (key === undefined) {
      const turn = s.turnOf.get(view.id)
      // A streamed message, or a turn's end notice, is never above the logged items of its own turn.
      const end = (view.kind === 'assistant' || view.kind === 'notice') && turn !== undefined ? turnEnd.get(turn) : undefined
      key = Math.max(anchor, end ?? -Infinity) + 1e-6
    }
    anchor = key
    return { view, key, index }
  })
  keyed.sort((a, b) => a.key - b.key || a.index - b.index)
  if (keyed.every((k, i) => k.index === i)) return s
  return { ...s, items: keyed.map((k) => k.view) }
}

/** Folds one wire event. `id` is the SSE `id:` line; omit it for ephemeral events. */
export function applyEvent(s: ConversationState, e: { id?: string; event: OAISessionEvent }): ConversationState {
  let next = s
  if (e.id !== undefined) {
    if (s.seen.has(e.id) || isAtOrBefore(e.id, s.lastEventId)) return s
    const seen = new Set(s.seen)
    seen.add(e.id)
    next = { ...s, seen, lastEventId: e.id }
  }
  const after = settleReasoning(actionsLast(reduce(next, e.event, e.id === undefined)))
  return after.writing !== undefined && endsWriting(e.event) ? { ...after, writing: undefined } : after
}

/** The words themselves are here now, or the turn is over. */
function endsWriting(event: OAISessionEvent): boolean {
  switch (event.type) {
    case 'agent.session.idle': case 'agent.session.failed':
    case 'agent.session.turn.completed': case 'agent.session.turn.failed': case 'agent.session.turn.cancelled':
    case 'agent.session.turn.output_text.delta': case 'agent.session.turn.output_text.done':
      return true
    case 'agent.session.turn.item.added': case 'agent.session.turn.item.done':
      return event.item.type === 'message' && event.item.role === 'assistant'
    default:
      return false
  }
}

/**
 * A reasoning view stops streaming once its step is over: a later view of the
 * same turn exists that is not its own step's message still without text.
 */
function settleReasoning(s: ConversationState): ConversationState {
  let items: MessageView[] | null = null
  s.items.forEach((v, i) => {
    if (v.kind !== 'reasoning' || !v.streaming) return
    const turn = s.turnOf.get(v.id)
    const own = messageIdOf(v.id)
    const later = s.items.slice(i + 1).some((w) => s.turnOf.get(w.id) === turn && !(w.id === own && w.kind === 'assistant' && !w.text.trim()))
    if (!later) return
    items ??= s.items.slice()
    items[i] = { ...v, streaming: false }
  })
  return items ? { ...s, items } : s
}

/**
 * Shows a just-sent message before the server echoes it; replaced by the
 * server item with the same text. Sent during a turn, it belongs to that turn
 * (steering), so later replies of the turn follow it.
 */
export function appendLocalUserMessage(s: ConversationState, text: string, files?: UserFile[]): ConversationState {
  const n = s.items.filter((v) => v.id.startsWith(LOCAL_PREFIX)).length + 1
  return place(s, { kind: 'user', id: `${LOCAL_PREFIX}${n}`, text, ...(files?.length ? { files } : {}) }, s.openTurn ?? undefined, true)
}

/** Drops the latest optimistic message with this text (its send failed). */
export function removeLocalUserMessage(s: ConversationState, text: string): ConversationState {
  const index = s.items.findLastIndex((v) => v.kind === 'user' && v.id.startsWith(LOCAL_PREFIX) && v.text === text)
  if (index === -1) return s
  return { ...s, items: [...s.items.slice(0, index), ...s.items.slice(index + 1)] }
}

/**
 * Pending actions always render after the conversation: an approval taken from
 * the session snapshot can arrive before the history it belongs to.
 */
function actionsLast(s: ConversationState): ConversationState {
  const firstAction = s.items.findIndex((v) => v.kind === 'action')
  if (firstAction === -1 || s.items.slice(firstAction).every((v) => v.kind === 'action')) return s
  return {
    ...s,
    items: [...s.items.filter((v) => v.kind !== 'action'), ...s.items.filter((v) => v.kind === 'action')],
  }
}

/** An SSE id as (`n`, `sub`): `12` is (12, 0), `12.3` is (12, 3); anything else is not an id. */
function framePosition(id: string): [number, number] | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(id)
  return match ? [Number(match[1]), match[2] === undefined ? 0 : Number(match[2])] : null
}

export function isAtOrBefore(id: string, last: string | null): boolean {
  if (last === null) return false
  const a = framePosition(id)
  const b = framePosition(last)
  if (!a || !b) return false
  return a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1])
}

/** Upserts a streamed top-level item into `log` by id (subagent items stay in `subagents`). */
function upsertLog(s: ConversationState, item: StoredSessionItem): ConversationState {
  if (item.subagent_id || item.taken_back || s.takenIds.has(item.id)) return s
  const index = s.log.findIndex((i) => i.id === item.id)
  if (index === -1) return { ...s, log: [...s.log, item] }
  // The event of a message had no times before the API of 2026-12-26; the ones read with the history stay.
  const known = s.log[index]
  const timing = 'timing' in known && !('timing' in item) ? { timing: known.timing } : {}
  return { ...s, log: s.log.with(index, { ...item, ...timing } as StoredSessionItem) }
}

type SubagentEvent = Extract<OAISessionEvent, { type: `agent.session.subagent.${string}` }>

/**
 * A live subagent event updates its run in `subagents` (the run's resource,
 * a turn, or an item, each upserted by id) and then its card. An item or
 * turn for a child not known yet is dropped: the next `/subagents` read has it.
 */
function applySubagentEvent(s: ConversationState, event: SubagentEvent): ConversationState {
  const id = 'subagent' in event ? event.subagent.id : event.subagent_id
  const index = s.subagents.findIndex((run) => run.subagent.id === id)
  const current: SubagentActivity | undefined = index === -1 ? undefined : s.subagents[index]
  let run: SubagentActivity
  if ('subagent' in event) {
    run = { ...(current ?? { turns: [] }), subagent: event.subagent }
    if (event.type === 'agent.session.subagent.updated') {
      const at = run.turns.findIndex((t) => t.id === event.turn.id)
      run = { ...run, turns: at === -1 ? [...run.turns, event.turn] : run.turns.with(at, event.turn) }
    }
  } else {
    if (!current) return s
    const items = current.items ?? []
    const at = items.findIndex((i) => i.id === event.item.id)
    const item = { ...event.item, subagent_id: id }
    run = { ...current, items: at === -1 ? [...items, item] : items.with(at, item) }
  }
  const children = index === -1 ? [...s.subagents, run] : s.subagents.with(index, run)
  return applySubagents(s, children)
}

/** Replaces the jobs with a fresh read (`GET .../jobs`). */
export function applyJobs(s: ConversationState, jobs: OAIJob[]): ConversationState {
  return { ...s, jobs }
}

/** Upserts one job from a stream event, keeping the output last read (events carry none). */
function upsertJob(s: ConversationState, job: OAIJob): ConversationState {
  const at = s.jobs.findIndex((j) => j.id === job.id)
  if (at === -1) return { ...s, jobs: [...s.jobs, job] }
  const output = job.output ?? s.jobs[at].output
  return { ...s, jobs: s.jobs.with(at, output ? { ...job, output } : job) }
}

function reduce(s: ConversationState, event: OAISessionEvent, ephemeral: boolean): ConversationState {
  switch (event.type) {
    case 'agent.session.created':
    case 'agent.session.idle':
    case 'agent.session.in_progress':
    case 'agent.session.requires_action':
    case 'agent.session.failed':
      return applyStatus(s, event, ephemeral)
    case 'agent.session.turn.created':
    case 'agent.session.turn.in_progress':
      return event.turn.subagent_id ? placeSubagent(s, event.turn) : { ...upsertTurn(s, event.turn), openTurn: event.turn.id }
    case 'agent.session.turn.completed':
    case 'agent.session.turn.failed':
    case 'agent.session.turn.cancelled':
      return applyTurnEnd(s, event.turn)
    case 'agent.session.item.done':
      return applyItem(upsertLog(s, event.item), event.item, true, event.turn_id ?? undefined)
    case 'agent.session.turn.item.added':
      return applyItem(upsertLog(s, event.item), event.item, false, event.turn_id)
    case 'agent.session.turn.item.done':
      return applyItem(upsertLog(s, event.item), event.item, true, event.turn_id)
    case 'agent.session.subagent.created':
    case 'agent.session.subagent.updated':
    case 'agent.session.subagent.closed':
    case 'agent.session.subagent.item.added':
    case 'agent.session.subagent.item.done':
      return applySubagentEvent(s, event)
    case 'agent.session.job.updated':
      return upsertJob(s, event.job)
    case 'agent.session.job.removed':
      return s.jobs.some((j) => j.id === event.job_id) ? { ...s, jobs: s.jobs.filter((j) => j.id !== event.job_id) } : s
    case 'agent.session.rewound':
      return rewound(s, event.item_ids, event.turn_ids)
    case 'agent.session.learning.proposed':
      if (s.learning.some((n) => n.id === event.event_id)) return s
      return { ...s, learning: [...s.learning, { id: event.event_id, agentId: event.agent_id, kind: event.kind, name: event.name, preview: event.preview, status: event.status }] }
    case 'agent.session.writing':
      return { ...s, writing: event.text === '' && event.doing === undefined ? undefined : { text: event.text, ...(event.doing ? { doing: event.doing } : {}) } }
    case 'agent.session.tool_call.delta':
      return applyCallDelta(s, event)
    case 'agent.session.approval.auto':
      return applyAutoAllowed(s, event.call_id, event.decided_by)
    case 'agent.session.turn.output_text.delta': {
      const current = find(s.items, event.item_id)
      if (s.takenIds.has(event.item_id)) return s
      if (current?.kind === 'assistant' && !current.streaming) return s // replay of a finished message
      const text = (current?.kind === 'assistant' ? current.text : '') + event.delta
      return placeAssistant(s, { kind: 'assistant', id: event.item_id, text, streaming: true }, event.turn_id)
    }
    case 'agent.session.turn.output_text.done': {
      if (s.takenIds.has(event.item_id)) return s
      const current = find(s.items, event.item_id)
      const streaming = current?.kind === 'assistant' ? current.streaming : true
      return placeAssistant(s, { kind: 'assistant', id: event.item_id, text: event.text, streaming }, event.turn_id)
    }
    case 'error':
      return place(s, { kind: 'notice', id: `notice:${event.event_id}`, level: 'failed', message: event.error.message }, undefined)
    default:
      return s
  }
}

function applyCallDelta(s: ConversationState, e: Extract<OAISessionEvent, { type: 'agent.session.tool_call.delta' }>): ConversationState {
  if (s.items.some((v) => v.kind === 'tool' && v.callId === e.call_id)) return s
  const index = s.liveCalls.findIndex((c) => c.callId === e.call_id)
  const current = index === -1 ? { callId: e.call_id, name: e.name, args: '', broken: false } : s.liveCalls[index]!
  if (current.broken) return s
  const call = e.offset === current.args.length ? { ...current, args: current.args + e.delta } : { ...current, broken: true }
  return { ...s, liveCalls: index === -1 ? [...s.liveCalls, call] : s.liveCalls.with(index, call) }
}

function actionKey(action: OAIRequiredAction): string {
  switch (action.type) {
    case 'approval':
      return action.id
    case 'function_call':
      return action.call_id
    case 'environment_connection':
      return action.environment_id
  }
}

function applyStatus(s: ConversationState, event: OAISessionStatusEvent, ephemeral: boolean): ConversationState {
  const incoming = event.session.required_actions ?? []
  // Ephemeral frames carry the full action list; durable frames only the non-approval actions.
  const owned = (a: OAIRequiredAction) => ephemeral || a.type !== 'approval'
  const wanted = new Map(incoming.filter(owned).map((a) => [`action:${actionKey(a)}`, a]))

  let items = s.items.filter((v) => v.kind !== 'action' || !owned(v.action) || wanted.has(v.id))
  for (const [id, action] of wanted) {
    const view: ActionView = { kind: 'action', id, action }
    items = find(items, id) ? items.map((v) => (v.id === id ? view : v)) : [...items, view]
  }

  let status = event.session.status
  const pendingApproval = items.some((v) => v.kind === 'action' && v.action.type === 'approval')
  if (status === 'in_progress' && pendingApproval) status = 'requires_action'
  return { ...s, status, items }
}

function applyTurnEnd(s: ConversationState, turn: OAITurn): ConversationState {
  if (turn.subagent_id) return placeSubagent(s, turn)
  const recorded = upsertTurn(s, turn)
  let next: ConversationState = {
    ...recorded,
    liveCalls: [],
    openTurn: s.openTurn === turn.id ? null : s.openTurn,
    items: recorded.items.map((v) => ((v.kind === 'assistant' || v.kind === 'reasoning') && v.streaming ? { ...v, streaming: false } : v)),
  }
  if (turn.status === 'failed') {
    next = place(next, { kind: 'notice', id: `notice:${turn.id}`, level: 'failed', message: turn.error?.message ?? 'The turn failed' }, turn.id)
  } else if (turn.status === 'cancelled') {
    const interrupted = turn.error?.code === 'interrupted'
    next = place(next, {
      kind: 'notice',
      id: `notice:${turn.id}`,
      level: interrupted ? 'interrupted' : 'cancelled',
      message: interrupted ? (turn.error?.message ?? 'Interrupted') : 'Stopped',
    }, turn.id)
  }
  return next
}

/** A turn event for a subagent (if a backend ever streams one) updates its card. */
function placeSubagent(s: ConversationState, turn: OAITurn): ConversationState {
  const terminal = turn.status === 'completed' || turn.status === 'failed' || turn.status === 'cancelled'
  return placeSubagentView(s, turn.subagent_id ?? turn.id, {
    status: turn.status,
    startedAt: turn.started_at ?? turn.created_at,
    endedAt: terminal ? (turn.completed_at ?? undefined) : undefined,
  })
}

const SUBAGENT_NAME = 'Subagent'

/** The view id of the user message a direct run starts with. */
const directUserId = (subagentId: string): string => `direct:${subagentId}`

/** A coding run's own status word as the card's status; helpers without one keep their turn's. */
function runStatusOf(subagent: OAISubagent): string | undefined {
  switch (subagent.run_status) {
    case 'running': return 'in_progress'
    case 'completed': return 'completed'
    case 'failed': case 'interrupted': return 'failed'
    case 'cancelled': return 'cancelled'
    default: return undefined
  }
}

function runExtras(subagent: OAISubagent): Pick<SubagentView, 'runStatus' | 'failure' | 'usage' | 'plan' | 'changes'> {
  return {
    ...(subagent.run_status === undefined ? {} : { runStatus: subagent.run_status }),
    ...(subagent.failure === undefined ? {} : { failure: subagent.failure }),
    ...(subagent.usage === undefined ? {} : { usage: subagent.usage }),
    ...(subagent.plan === undefined ? {} : { plan: subagent.plan }),
    ...(subagent.changes === undefined ? {} : { changes: subagent.changes }),
    ...(subagent.pages === undefined ? {} : { pages: subagent.pages }),
  }
}

/**
 * Upserts the card of `subagentId`. A new card goes right after the call that
 * started it (its output names the child), else at the end of the open turn.
 */
function placeSubagentView(
  s: ConversationState,
  subagentId: string,
  update: Pick<SubagentView, 'status' | 'startedAt' | 'endedAt' | 'model'> & {
    name?: string | undefined
    provider?: string | undefined
    transcriptId?: string | undefined
    extra?: Pick<SubagentView, 'runStatus' | 'failure' | 'usage' | 'plan' | 'changes'>
    task?: string | undefined
  },
): ConversationState {
  const id = `subagent:${subagentId}`
  const current = find(s.items, id)
  const previous = current?.kind === 'subagent' ? current : undefined
  const spawn = s.items.find((v): v is ToolView => v.kind === 'tool' && typeof v.output === 'string' && v.output.includes(subagentId))
  // The `subagent` tool's arguments: `description` (display name), `prompt`, and optional `provider`/`model`/`reasoning_effort`;
  // `delegate_to_agent`'s are `agent` and `task`.
  const args = spawn && spawn.args && typeof spawn.args === 'object' ? (spawn.args as Record<string, unknown>) : undefined
  const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)
  // `delegate_to_agent` (a saved agent) names it by `agent` ("Echo helper (Yours)") and asks with `task`.
  // `delegate` names who by `to` ("Reviewer (Yours)", "helper", "claude-code") and asks with `task`.
  const ask = delegationAsk(args)
  const delegated = ask.name !== undefined && text(args?.description) === undefined ? ask.name : undefined
  const name = update.name ?? text(args?.description) ?? delegated ?? previous?.name ?? SUBAGENT_NAME
  const prompt = update.task ?? text(args?.prompt) ?? text(args?.task) ?? previous?.prompt
  // Cards of `delegate` and of coding runs show the task's first line; old helper cards stay as they were.
  const titled = previous?.titled === true || update.provider !== undefined || update.extra?.runStatus !== undefined || spawn?.name === 'delegate'
  const direct = update.task !== undefined ? s.subagents.find((r) => r.subagent.id === subagentId)?.subagent.direct === true : previous?.direct
  const brain = update.task !== undefined ? s.subagents.find((r) => r.subagent.id === subagentId)?.subagent.brain === true : previous?.brain
  const model = update.model ?? previous?.model ?? text(args?.model)
  const provider = update.provider ?? previous?.provider ?? text(args?.provider)
  const transcriptId = update.transcriptId ?? previous?.transcriptId
  const view: SubagentView = {
    kind: 'subagent',
    id,
    sessionId: s.sessionId,
    subagentId,
    name,
    ...(prompt === undefined ? {} : { prompt }),
    ...(model === undefined ? {} : { model }),
    ...(provider === undefined ? {} : { provider }),
    ...(transcriptId === undefined ? {} : { transcriptId }),
    status: update.status,
    startedAt: update.startedAt ?? (current?.kind === 'subagent' ? current.startedAt : undefined),
    endedAt: update.endedAt,
    ...(previous?.runStatus === undefined ? {} : { runStatus: previous.runStatus, failure: previous.failure ?? null }),
    ...(previous?.usage === undefined ? {} : { usage: previous.usage }),
    ...(previous?.plan === undefined ? {} : { plan: previous.plan }),
    ...(previous?.changes === undefined ? {} : { changes: previous.changes }),
    ...(previous?.pages === undefined ? {} : { pages: previous.pages }),
    ...update.extra,
    ...(titled ? { titled } : {}),
    ...(direct ? { direct } : {}),
    ...(brain ? { brain } : {}),
  }
  if (current || !spawn) return place(s, view, s.turnOf.get(id) ?? (spawn && s.turnOf.get(spawn.id)) ?? s.openTurn ?? undefined)
  const at = s.items.indexOf(spawn) + 1
  const turn = s.turnOf.get(spawn.id)
  const turnOf = turn ? new Map(s.turnOf).set(id, turn) : s.turnOf
  return { ...s, items: [...s.items.slice(0, at), view, ...s.items.slice(at)], turnOf }
}

/** Puts the brain's own helper on a card, and its steps and report in that card; null for any other item. */
function placeHelperStep(s: ConversationState, item: StoredSessionItem, turn: string | undefined): ConversationState | null {
  const card = (callId: string | undefined) => (callId === undefined ? undefined : s.items.find((v): v is SubagentView => v.kind === 'subagent' && v.steps !== undefined && v.subagentId === callId))
  const add = (steps: StoredSessionItem[], step: StoredSessionItem) => (steps.some((other) => other.id === step.id) ? steps.map((other) => (other.id === step.id ? step : other)) : [...steps, step])
  const parent = card(item.parent_call_id)
  if (parent !== undefined) {
    const { parent_call_id: _parent, ...step } = item
    return place(s, { ...parent, steps: add(parent.steps!, step as StoredSessionItem) }, turn)
  }
  const seconds = (ms: number | null | undefined) => (typeof ms === 'number' ? ms / 1000 : undefined)
  if (item.type === 'function_call' && isOwnHelper(item.name)) {
    const ask = delegationAsk(parseArgs(item.arguments))
    if (ask.task === undefined) return null
    const current = card(item.call_id)
    const ended = TERMINAL_TURN.has(s.turns.find((t) => t.id === turn)?.status ?? 'in_progress')
    return place({ ...s, liveCalls: s.liveCalls.filter((c) => c.callId !== item.call_id) }, current ?? {
      kind: 'subagent', id: item.id, sessionId: s.sessionId, subagentId: item.call_id, name: ask.name ?? SUBAGENT_NAME, prompt: ask.task,
      ...(ask.model === undefined ? {} : { model: ask.model }),
      status: ended ? 'cancelled' : 'in_progress', startedAt: seconds(item.timing?.started_at_ms), steps: [],
    }, turn)
  }
  const own = item.type === 'function_call_output' ? card(item.call_id) : undefined
  if (own === undefined || item.type !== 'function_call_output') return null
  const text = helperReport(item.output)
  const report = { id: `${own.id}:report`, type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text }] } as unknown as StoredSessionItem
  const failed = item.status === 'failed' || item.status === 'incomplete' || Boolean(item.error)
  return place(s, { ...own, status: failed ? 'failed' : 'completed', endedAt: seconds(item.timing?.completed_at_ms), steps: text === '' ? own.steps! : add(own.steps!, report) }, turn)
}

function applyItem(s: ConversationState, item: OAISessionItem, done: boolean, eventTurn?: string): ConversationState {
  const turn = item.turn_id || eventTurn
  if (s.takenIds.has(item.id) || (turn !== undefined && s.takenIds.has(turn))) return s
  if ((item as StoredSessionItem).taken_back) return drop(s, new Set([item.id]))
  const nested = placeHelperStep(s, item, turn)
  if (nested !== null) return nested
  switch (item.type) {
    case 'message': {
      const text = item.content.map((part) => ('text' in part ? part.text : '')).join('')
      if (item.role === 'user') {
        const files = item.content.flatMap((part): UserFile[] =>
          'filename' in part ? [{ id: part.file_id, name: part.filename, bytes: part.bytes, mediaType: part.media_type }] : [],
        )
        return placeUser(s, { kind: 'user', id: item.id, text, ...(files.length ? { files } : {}) }, turn)
      }
      const current = find(s.items, item.id)
      if (!done && current?.kind === 'assistant') {
        // `item.added` for a message we already show (streamed, or loaded from items): keep it as is.
        return current.streaming || !text ? s : placeAssistant(s, { ...current, text }, turn)
      }
      // A message streams until its turn ends, even once it is saved.
      const streaming = current?.kind === 'assistant' && current.streaming ? true : !done && item.status === 'in_progress'
      return placeAssistant(s, { kind: 'assistant', id: item.id, text, streaming }, turn)
    }
    case 'reasoning': {
      const text = (item.summary ?? []).map((p) => p.text).join('')
      // A finished step never streams again; `settleReasoning` ends the current one.
      const current = find(s.items, item.id)
      const streaming = turn !== undefined && turn === s.openTurn && (current?.kind !== 'reasoning' || current.streaming)
      const placed = place(s, { kind: 'reasoning', id: item.id, text, streaming }, turn)
      // It is saved when its step ends, while the words of that step already stand here: the thought came before them.
      const at = placed.items.findIndex((v) => v.id === item.id)
      const words = placed.items[at - 1]
      if (current !== undefined || words?.kind !== 'assistant' || !words.streaming || placed.turnOf.get(words.id) !== turn) return placed
      return { ...placed, items: [...placed.items.slice(0, at - 1), placed.items[at]!, words, ...placed.items.slice(at + 1)] }
    }
    case 'function_call':
      return placeTool(s, {
        kind: 'tool',
        id: item.id,
        callId: item.call_id,
        name: item.name,
        args: parseArgs(item.arguments),
        status: toolStatus(item.status, 'running'),
      }, turn)
    case 'mcp_call':
      return placeTool(s, {
        kind: 'tool',
        id: item.id,
        callId: item.id,
        name: `${item.server_label}.${item.name}`,
        args: item.arguments,
        status: toolStatus(item.status, 'running'),
        ...withOutput(item.error ?? item.output),
      }, turn)
    case 'command_execution':
      return placeTool(s, {
        kind: 'tool',
        id: item.id,
        callId: item.id,
        name: COMMAND,
        args: item.cwd === undefined ? { command: item.command } : { command: item.command, cwd: item.cwd },
        status: toolStatus(item.status, 'running'),
        ...withOutput(item.output),
      }, turn)
    case 'slash_command':
      return place(s, {
        kind: 'command',
        id: item.id,
        name: item.name,
        ...(item.args ? { args: item.args } : {}),
        ok: item.status === 'completed',
        ...(item.text ? { text: item.text } : {}),
      }, turn)
    case 'function_call_output': {
      // A shell command's output carries a call id its `command_execution` item does not
      // have: it finishes the latest command of its turn that has no output yet.
      const call =
        s.items.find((v): v is ToolView => v.kind === 'tool' && v.callId === item.call_id) ??
        s.items.findLast((v): v is ToolView => v.kind === 'tool' && v.name === COMMAND && v.output === undefined && (!turn || s.turnOf.get(v.id) === turn))
      if (!call) return s
      const failed = item.status === 'failed' || item.status === 'incomplete' || Boolean(item.error)
      return place(s, { ...call, status: failed ? 'failed' : 'done', output: item.output, ...(item.connect_request ? { connect: item.connect_request } : {}), ...(item.images?.length ? { images: item.images } : {}) }, turn)
    }
    default:
      return s
  }
}

const COMMAND = 'command'
const REASONING_PREFIX = 'item_reason_'
const MESSAGE_PREFIX = 'item_msg_'

/** The message of the same step: `item_reason_N` ↔ `item_msg_N` (backend `src/items.ts`). */
function messageIdOf(reasoningId: string): string {
  return reasoningId.startsWith(REASONING_PREFIX) ? MESSAGE_PREFIX + reasoningId.slice(REASONING_PREFIX.length) : ''
}

/** Upserts an assistant message. */
function placeAssistant(s: ConversationState, view: AssistantView, turn: string | undefined): ConversationState {
  return place(s, view, turn)
}

function toolStatus(status: ToolCallStatus, inProgress: ToolView['status']): ToolView['status'] {
  if (status === 'completed') return 'done'
  if (status === 'in_progress') return inProgress
  return 'failed'
}

function withOutput(output: unknown): { output?: unknown } {
  return output === undefined || output === null ? {} : { output }
}

function parseArgs(args: Record<string, unknown> | string): unknown {
  if (typeof args !== 'string') return args
  try {
    return JSON.parse(args) as unknown
  } catch {
    return args
  }
}

/**
 * A re-sent call item never regresses a finished tool or drops its output. A
 * call first seen after its turn ended is settled at once.
 */
/**
 * Marks the call a live `approval.auto` event names; with no call id (or none shown yet that matches) it marks the
 * newest running call, since a call is allowed just before it runs.
 */
function applyAutoAllowed(s: ConversationState, callId: string | undefined, by: AutoAllowed): ConversationState {
  const view =
    (callId === undefined ? undefined : s.items.find((v): v is ToolView => v.kind === 'tool' && v.callId === callId)) ??
    s.items.findLast((v): v is ToolView => v.kind === 'tool' && v.status === 'running' && v.autoAllowed === undefined)
  const autoAllowed = callId === undefined ? s.autoAllowed : new Map(s.autoAllowed).set(callId, by)
  if (view === undefined) return { ...s, autoAllowed }
  return { ...s, autoAllowed, items: s.items.map((v) => (v === view ? { ...view, autoAllowed: by } : v)) }
}

function placeTool(s: ConversationState, next: ToolView, turn: string | undefined): ConversationState {
  const current = find(s.items, next.id)
  const by = (current?.kind === 'tool' ? current.autoAllowed : undefined) ?? s.autoAllowed.get(next.callId)
  const view = by === undefined ? next : { ...next, autoAllowed: by }
  // The saved call replaces the one being written.
  if (s.liveCalls.some((c) => c.callId === next.callId)) s = { ...s, liveCalls: s.liveCalls.filter((c) => c.callId !== next.callId) }
  if (current?.kind === 'tool' && current.status !== 'running') {
    return place(s, { ...view, status: current.status, ...withOutput(current.output ?? view.output) }, turn)
  }
  const record = turn ? s.turns.find((t) => t.id === turn) : undefined
  if (view.status === 'running' && view.output === undefined && record && TERMINAL_TURN.has(record.status)) {
    return place(s, { ...view, status: endedToolStatus(record.status) }, turn)
  }
  return place(s, view, turn)
}

/** A server user message replaces the optimistic one with the same text, in its position. */
function placeUser(s: ConversationState, view: UserView, turn: string | undefined): ConversationState {
  if (find(s.items, view.id)) return place(s, view, turn)
  const local = s.items.find((v) => v.kind === 'user' && v.id.startsWith(LOCAL_PREFIX) && v.text === view.text)
  if (!local) return place(s, view, turn)
  const turnOf = new Map(s.turnOf)
  turnOf.delete(local.id)
  if (turn) turnOf.set(view.id, turn)
  return { ...s, turnOf, items: s.items.map((v) => (v === local ? view : v)) }
}

function find(items: MessageView[], id: string): MessageView | undefined {
  return items.find((v) => v.id === id)
}

/**
 * Upserts `view` by id. An existing view is replaced in place. A new one goes
 * right after the last view of `turn` (or at the end without a turn, or when
 * `append`).
 */
function place(s: ConversationState, view: MessageView, turn: string | undefined, append = false): ConversationState {
  const index = s.items.findIndex((v) => v.id === view.id)
  const turnOf = turn && !s.turnOf.has(view.id) ? new Map(s.turnOf).set(view.id, turn) : s.turnOf
  if (index !== -1) {
    const items = s.items.slice()
    items[index] = view
    return { ...s, items, turnOf }
  }
  let at = s.items.length
  if (turn && !append) {
    const last = s.items.findLastIndex((v) => s.turnOf.get(v.id) === turn)
    if (last !== -1) at = last + 1
  }
  return { ...s, items: [...s.items.slice(0, at), view, ...s.items.slice(at)], turnOf }
}
