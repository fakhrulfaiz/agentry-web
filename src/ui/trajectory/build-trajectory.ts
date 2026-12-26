/**
 * The trajectory of a chat: what the agent did, turn by turn, as ledger
 * records (User, Assistant step, Tool, and Subtool for a subagent's own
 * activity under the call that delegated to it). Pure; no I/O.
 *
 * Built from what Agentry exposes: turn records (`GET /turns`: status, start
 * and end in Unix seconds, token usage), saved items (`GET /items`) and
 * subagents with their turns and items. Items carry their own timing from the
 * Session log (`timing`, epoch ms: a step's start, first token and end, a
 * tool call's start and end, a message's log time) and an assistant step its
 * token usage; older items without it fall back to their turn. Nothing is
 * invented: missing timing stays undefined.
 *
 * Assistant steps: the backend saves a step as `item_reason_N` (thinking) and
 * `item_msg_N` (its text, without the thinking). They form one
 * Assistant record "Step k" (k counts steps in the turn). Tool calls belong to
 * the step before them (`stepId`), which is what the Calls fold groups.
 *
 * An agent such as Claude Code that answers instead of Agentry's own loop
 * leaves no turn: each of its runs is a turn here, with its steps as the
 * chat's own. Helpers it starts itself nest under their call.
 *
 * Status: a tool call is completed or failed once its output arrives; without
 * output it is pending while its turn runs, and settles with the turn
 * (completed, failed when the turn failed, cancelled when it was stopped).
 * Steps are pending while their turn runs; the last step of a failed or
 * cancelled turn takes that status.
 */
import { delegationAsk, isOwnHelper, startsHelper } from '@/chat/delegation'
import type { OAIItemTiming, OAISubagent, OAITokenUsage, OAITurn, StoredSessionItem, TurnStatus } from '@/api/types'

export type RecordKind = 'user' | 'assistant' | 'tool' | 'subtool'
export type RecordStatus = 'pending' | 'completed' | 'failed' | 'cancelled'

export interface TrajectoryRecord {
  /** Unique within the trajectory. */
  id: string
  kind: RecordKind
  /** For a subtool: what it is inside the subagent. */
  subKind?: Exclude<RecordKind, 'subtool'>
  /** The conversation row that shows it (a subtool shows in its delegating call). */
  chatItemId: string
  turnId: string | null
  status: RecordStatus
  /** One-line preview. */
  title: string
  /** Assistant step number within its turn. */
  step?: number
  /** Tool name as recorded. */
  name?: string
  /** The call's own id: what an approval names. */
  callId?: string
  /** User text, or tool arguments. */
  input?: unknown
  /** Assistant text, or tool output. */
  output?: unknown
  thinking?: string
  /** An assistant step's model, or the model a subagent ran (its resource's `model`, else the call's `model` argument). */
  model?: string
  /** For a `subagent` call: what the subagent was asked (the call's `prompt`). */
  prompt?: string
  /** Unix seconds (fractional); only when recorded. */
  startedAt?: number
  /** An assistant step's first streamed token. */
  firstTokenAt?: number
  endedAt?: number
  usage?: OAITokenUsage
  /** The Assistant step a tool call belongs to. */
  stepId?: string
  /** A subagent's activity under the call that delegated to it. */
  subcalls?: TrajectoryRecord[]
  /** The run it started: a subagent's id, or this record's own id for a helper an agent started inside its run. */
  subagentId?: string
  /** The person sent the work, not the chat's agent (`@Claude Code …`). */
  isDirect?: boolean
}

export interface TrajectoryTurn {
  id: string
  /** 1-based, in order. */
  index: number
  status: TurnStatus
  startedAt: number
  endedAt?: number
  usage?: OAITokenUsage
  records: TrajectoryRecord[]
}

export interface Trajectory {
  turns: TrajectoryTurn[]
  /** Records whose turn is not (yet) known. */
  between: TrajectoryRecord[]
}

/** What to call the one a call gave work to: its name, or its task when it is just a helper. */
export function helperName(call: TrajectoryRecord): string {
  const isPlain = call.title === '' || call.title === 'Helper' || call.title === 'Fork'
  return isPlain && call.prompt ? firstLine(call.prompt, 40) : call.title || 'Subagent'
}

/** One subagent with its turns and, once loaded, its items. */
export interface SubagentRun {
  subagent: OAISubagent
  turns: OAITurn[]
  items?: StoredSessionItem[]
}

const TERMINAL = new Set<TurnStatus>(['completed', 'failed', 'cancelled'])
const PREVIEW_MAX = 120
const COMMAND = 'command'

export function firstLine(text: string, max = PREVIEW_MAX): string {
  const line = text.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/** Text without Markdown emphasis, code and heading marks (for previews). */
export function plain(markdown: string): string {
  return markdown.replace(/^#+\s*/gm, '').replace(/[*_`]+/g, '')
}

export function parseArgs(args: unknown): unknown {
  if (typeof args !== 'string') return args
  try {
    return JSON.parse(args) as unknown
  } catch {
    return args
  }
}

/** A one-line hint of tool arguments: the first string value, else the first string list, else compact JSON. */
export function argumentSummary(args: unknown): string {
  const source = parseArgs(args)
  let text: string
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    const values = Object.values(source as Record<string, unknown>)
    const first = values.find((v) => typeof v === 'string')
    const list = values.find((v): v is string[] => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string'))
    text = typeof first === 'string' ? first : list ? list.join(', ') : JSON.stringify(source)
  } else {
    text = typeof source === 'string' ? source : (JSON.stringify(source) ?? '')
  }
  return firstLine(text.replace(/\s+/g, ' '), 80)
}

interface Scope {
  /** Prefix for record ids (a subagent's items reuse the parent's item ids). */
  prefix: string
  /** The chat row that shows the records; absent: each record at its own item. */
  chatItemId?: string
  /** The records belong to a call (subtools). */
  isNested?: boolean
  turnStatus(turnId: string): TurnStatus | undefined
  model?: string
}

const secs = (ms: number | undefined): number | undefined => (typeof ms === 'number' ? ms / 1000 : undefined)

/** Copies an item's recorded timing onto its record (fields the item lacks stay as they were). */
function applyTiming(record: TrajectoryRecord, timing: OAIItemTiming | undefined): void {
  const started = secs(timing?.started_at_ms)
  const first = secs(timing?.first_token_at_ms)
  const ended = secs(timing?.completed_at_ms)
  if (started !== undefined) record.startedAt = started
  if (first !== undefined) record.firstTokenAt = first
  if (ended !== undefined) record.endedAt = ended
}

/**
 * A turn's usage from its steps, the way DeepSeek Harness counts it: Input is
 * the context of the last step that reported usage (each step re-sends the
 * whole conversation, so adding inputs would count it again per step), while
 * Output and Think, produced once per step, are added up. Undefined when no
 * step reported any.
 */
export function turnUsageOf(list: (OAITokenUsage | undefined)[]): OAITokenUsage | undefined {
  const present = list.filter((u): u is OAITokenUsage => u !== undefined)
  const last = present.at(-1)
  if (!last) return undefined
  const output = present.reduce((n, u) => n + u.output_tokens, 0)
  const reasoning = present.reduce((n, u) => n + u.output_tokens_details.reasoning_tokens, 0)
  return {
    input_tokens: last.input_tokens,
    input_tokens_details: { cached_tokens: last.input_tokens_details.cached_tokens },
    output_tokens: output,
    output_tokens_details: { reasoning_tokens: reasoning },
    total_tokens: last.input_tokens + output,
  }
}

function stepNumberOf(id: string): string | null {
  const m = /^item_(?:reason|msg)_(\d+)$/.exec(id)
  return m ? m[1] : null
}

/** Records of one item list (top level or one subagent), in log order. */
function recordsOf(items: StoredSessionItem[], scope: Scope): TrajectoryRecord[] {
  const out: TrajectoryRecord[] = []
  const steps = new Map<string, TrajectoryRecord>()
  const stepCount = new Map<string, number>()
  const lastStep = new Map<string, TrajectoryRecord>()
  const calls = new Map<string, TrajectoryRecord>()
  const sub = scope.isNested === true

  const make = (kind: Exclude<RecordKind, 'subtool'>, itemId: string, turnId: string, fields: Partial<TrajectoryRecord>): TrajectoryRecord => ({
    id: `${scope.prefix}${itemId}`,
    kind: sub ? 'subtool' : kind,
    ...(sub ? { subKind: kind } : {}),
    chatItemId: scope.chatItemId ?? itemId,
    turnId: turnId || null,
    status: 'pending',
    title: '',
    ...fields,
  })

  const stepFor = (itemId: string, turnId: string): TrajectoryRecord => {
    const n = stepNumberOf(itemId)
    const key = `${turnId}:${n ?? itemId}`
    const existing = steps.get(key)
    if (existing) return existing
    const count = (stepCount.get(turnId) ?? 0) + 1
    stepCount.set(turnId, count)
    const record = make('assistant', itemId, turnId, { step: count, title: '', ...(scope.model ? { model: scope.model } : {}) })
    steps.set(key, record)
    lastStep.set(turnId, record)
    out.push(record)
    return record
  }

  for (const item of items) {
    // A command result is human-only output, not a step of the agent's work.
    if (item.type === 'slash_command') continue
    const turnId = item.turn_id
    switch (item.type) {
      case 'message': {
        const text = item.content.map((p) => ('text' in p ? p.text : '')).join('')
        if (item.role === 'user') {
          const user = make('user', item.id, turnId, { title: firstLine(text) || 'Message', input: text })
          // A message happens at one moment: when it was logged.
          const at = secs(item.timing?.completed_at_ms)
          if (at !== undefined) Object.assign(user, { startedAt: at, endedAt: at })
          out.push(user)
          break
        }
        const step = stepFor(item.id, turnId)
        applyTiming(step, item.timing)
        if (item.usage) step.usage = item.usage
        step.output = text
        if (text.trim()) {
          step.title = firstLine(plain(text))
          if (!sub && scope.chatItemId === undefined) step.chatItemId = item.id
        }
        break
      }
      case 'reasoning': {
        const text = (item.summary ?? []).map((p) => p.text).join('')
        const step = stepFor(item.id, turnId)
        applyTiming(step, item.timing)
        step.thinking = (step.thinking ? `${step.thinking}\n\n` : '') + text
        break
      }
      case 'function_call':
      case 'mcp_call':
      case 'command_execution': {
        const name = item.type === 'function_call' ? item.name : item.type === 'mcp_call' ? `${item.server_label}.${item.name}` : COMMAND
        const input = item.type === 'command_execution' ? { command: item.command, ...(item.cwd === undefined ? {} : { cwd: item.cwd }) } : parseArgs(item.arguments)
        const step = lastStep.get(turnId)
        const record = make('tool', item.id, turnId, { name, callId: item.type === 'function_call' ? item.call_id : item.id, input, title: argumentSummary(input), ...(step ? { stepId: step.id } : {}) })
        if (item.type !== 'mcp_call') applyTiming(record, item.timing)
        if (item.type !== 'function_call') {
          const output = item.type === 'mcp_call' ? (item.error ?? item.output) : item.output
          if (output !== undefined && output !== null) record.output = output
          // A shell command is sent as completed when it starts; one with a start, no end and no output still runs.
          const runs = item.type === 'command_execution' && record.output === undefined && record.startedAt !== undefined && record.endedAt === undefined
          if (item.status === 'completed') record.status = runs ? 'pending' : 'completed'
          else if (item.status === 'failed' || item.status === 'incomplete' || (item.type === 'mcp_call' && item.error)) record.status = 'failed'
        }
        calls.set(item.type === 'function_call' ? item.call_id : item.id, record)
        out.push(record)
        break
      }
      case 'function_call_output': {
        // A shell command's output carries a call id its command item lacks: it finishes the latest command without output.
        const call =
          calls.get(item.call_id) ??
          out.findLast((r) => r.name === COMMAND && r.output === undefined && r.turnId === (turnId || null))
        if (!call) break
        if (call.endedAt === undefined) {
          const ended = secs(item.timing?.completed_at_ms)
          if (ended !== undefined) call.endedAt = ended
        }
        call.output = item.output
        call.status = item.status === 'failed' || item.status === 'incomplete' || item.error ? 'failed' : 'completed'
        break
      }
    }
  }

  // Settle what the turn's end decides. A user message is received once saved.
  for (const record of out) {
    const kind = record.subKind ?? record.kind
    const status = record.turnId ? scope.turnStatus(record.turnId) : undefined
    if (kind === 'user') record.status = 'completed'
    else if (record.status === 'pending' && status && TERMINAL.has(status)) {
      const last = kind === 'tool' || lastStep.get(record.turnId ?? '') === record
      record.status = last && (status === 'failed' || status === 'cancelled') ? status : 'completed'
    }
    if (kind === 'assistant' && !record.title && record.thinking) record.title = firstLine(plain(record.thinking))
  }
  return out
}

const textValue = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined)
const argsOf = (record: TrajectoryRecord): Record<string, unknown> => (record.input && typeof record.input === 'object' ? (record.input as Record<string, unknown>) : {})

/** The records of an agent's run, each helper it started itself under the call that started it. */
function runRecords(items: StoredSessionItem[], scope: Scope): TrajectoryRecord[] {
  // A run names the call by its item, a chat's own brain by its call id.
  const ids = new Map(items.flatMap((item): [string, string][] => (item.type === 'function_call' ? [[item.call_id, item.id], [item.id, item.id]] : [[item.id, item.id]])))
  // The items kept of a run are limited, so a call can be missing: then its steps stay with the agent.
  const parentOf = (item: StoredSessionItem) => (item.parent_call_id === undefined ? undefined : ids.get(item.parent_call_id))
  const records = recordsOf(items.filter((item) => parentOf(item) === undefined), scope)
  const nest = (list: TrajectoryRecord[]) => {
    for (const record of list) {
      const inner = items.filter((item) => { const parent = parentOf(item); return parent !== undefined && `${scope.prefix}${parent}` === record.id })
      if (inner.length === 0 && !(record.name !== undefined && isOwnHelper(record.name))) continue
      const args = argsOf(record)
      record.subagentId = record.id
      record.title = firstLine(textValue(args.description) ?? textValue(args.subagent_type) ?? 'Helper', 80)
      const prompt = textValue(args.prompt)
      if (prompt) record.prompt = prompt
      record.subcalls = recordsOf(inner, { ...scope, isNested: true, chatItemId: record.chatItemId })
      // One in the background is answered at once and works on: its last step says how long.
      const last = Math.max(...record.subcalls.map((r) => r.endedAt ?? r.startedAt ?? 0), 0)
      if (record.endedAt !== undefined && last > record.endedAt) record.endedAt = last
      nest(record.subcalls)
    }
  }
  nest(records)
  return records
}

const itemsOf = (run: SubagentRun) => (run.items ?? []).map(({ subagent_id: _child, ...item }) => item as StoredSessionItem)

/** The row of the chat that shows a run the person started directly. */
const directRow = (runId: string) => `subagent:${runId}`

function runStatus(run: SubagentRun): RecordStatus {
  const last = run.turns.at(-1)
  if (!last) return run.subagent.status === 'closed' ? 'completed' : 'pending'
  if (last.status === 'failed' || last.status === 'cancelled') return last.status
  return TERMINAL.has(last.status) ? 'completed' : 'pending'
}

export function buildTrajectory(turns: OAITurn[], items: StoredSessionItem[], subagents: SubagentRun[] = [], options: { model?: string } = {}): Trajectory {
  const top = turns.filter((t) => !t.subagent_id)
  const statusOf = new Map(top.map((t) => [t.id, t.status]))
  const records = runRecords(
    items.filter((i) => !i.subagent_id),
    { prefix: '', turnStatus: (id) => statusOf.get(id), ...(options.model ? { model: options.model } : {}) },
  )

  // Subagent activity nests under the call that started it ("started subagent <id>"), at any depth.
  const link = (list: TrajectoryRecord[], above: ReadonlySet<string>) => {
    for (const record of list) {
      if ((record.subKind ?? record.kind) !== 'tool' || record.name === undefined) continue
      if (record.subcalls) { link(record.subcalls, above); continue }
      if (!startsHelper(record.name) || record.name === 'delegate_to_bot' || typeof record.output !== 'string') continue
      const run = subagents.find((r) => !above.has(r.subagent.id) && (record.output as string).includes(r.subagent.id))
      const args = argsOf(record)
      const description = textValue(args.description) ?? delegationAsk(args).name
      if (description) record.title = firstLine(description, 80)
      const prompt = textValue(args.prompt) ?? textValue(args.task)
      if (prompt) record.prompt = prompt
      const model = run?.subagent.model ?? textValue(args.model)
      if (model) record.model = model
      if (!run) continue
      nestRun(record, run, model)
      link(record.subcalls!, new Set([...above, run.subagent.id]))
    }
  }
  const nestRun = (record: TrajectoryRecord, run: SubagentRun, model: string | undefined) => {
    const childStatus = new Map(run.turns.map((t) => [t.id, t.status]))
    record.subagentId = run.subagent.id
    record.subcalls = runRecords(itemsOf(run), { prefix: `${run.subagent.id}/`, chatItemId: record.chatItemId, isNested: true, turnStatus: (id) => childStatus.get(id), ...(model ? { model } : {}) })
    const first = run.turns[0]
    const last = run.turns.at(-1)
    const start = first?.started_at ?? first?.created_at
    if (start) record.startedAt = start
    const status = runStatus(run)
    const end = status === 'pending' ? undefined : (last?.completed_at ?? run.subagent.closed_at)
    // The run, not the spawn call (which returns at once), decides when it ends: a running one has no end yet.
    if (end) record.endedAt = end
    else delete record.endedAt
    delete record.firstTokenAt
    // The call's own status follows the run it started.
    record.status = status
  }
  link(records, new Set())

  // A run the person started without a turn of the chat's agent: the chat's brain answering, or `@Claude Code …`.
  const directTurns = subagents.filter((run) => run.subagent.direct === true).flatMap((run): { turn: OAITurn; records: TrajectoryRecord[] }[] => {
    const turn = run.turns[0]
    if (turn === undefined) return []
    const id = run.subagent.id
    const own = runRecords(itemsOf(run), { prefix: `${id}/`, chatItemId: directRow(id), turnStatus: (turnId) => run.turns.find((t) => t.id === turnId)?.status })
    if (run.subagent.brain === true) {
      link(own, new Set([id]))
      return [{ turn, records: own }]
    }
    const call: TrajectoryRecord = { id: `${id}/call`, kind: 'tool', chatItemId: directRow(id), turnId: turn.id, status: 'pending', title: run.subagent.name ?? 'Subagent', name: 'delegate', input: { to: run.subagent.name, task: run.subagent.task }, isDirect: true }
    nestRun(call, run, undefined)
    link(call.subcalls!, new Set([id]))
    return [{ turn, records: [...own.filter((r) => r.kind === 'user'), call] }]
  })

  const byTurn = new Map<string, TrajectoryRecord[]>()
  const between: TrajectoryRecord[] = []
  for (const record of records) {
    if (record.turnId && statusOf.has(record.turnId)) {
      const list = byTurn.get(record.turnId)
      if (list) list.push(record)
      else byTurn.set(record.turnId, [record])
    } else between.push(record)
  }
  for (const direct of directTurns) byTurn.set(direct.turn.id, direct.records)
  const ordered = [...top, ...directTurns.map((direct) => direct.turn)]
    .map((turn, i) => ({ turn, i }))
    .sort((a, b) => a.turn.created_at - b.turn.created_at || a.i - b.i)
    .map(({ turn }, index): TrajectoryTurn => ({
      id: turn.id,
      index: index + 1,
      status: turn.status,
      startedAt: turn.started_at ?? turn.created_at,
      ...(turn.completed_at ? { endedAt: turn.completed_at } : {}),
      ...((): { usage?: OAITokenUsage } => {
        // DeepSeek Harness turns report no usage of their own; their steps do.
        const usage = turn.usage ?? turnUsageOf((byTurn.get(turn.id) ?? []).filter((r) => r.kind === 'assistant').map((r) => r.usage))
        return usage ? { usage } : {}
      })(),
      records: byTurn.get(turn.id) ?? [],
    }))
  return { turns: ordered, between }
}

/** Every record, depth first (subcalls after their call). */
export function allRecords(t: Trajectory): TrajectoryRecord[] {
  const out: TrajectoryRecord[] = []
  const walk = (list: TrajectoryRecord[]) => {
    for (const r of list) {
      out.push(r)
      if (r.subcalls) walk(r.subcalls)
    }
  }
  for (const turn of t.turns) walk(turn.records)
  walk(t.between)
  return out
}

const KIND_WORD: Record<RecordKind, string> = { user: 'user', assistant: 'assistant', tool: 'tool', subtool: 'subtool' }

function textOf(value: unknown): string {
  if (value === undefined || value === null) return ''
  return typeof value === 'string' ? value : (JSON.stringify(value) ?? '')
}

/** Record ids matching `query` (case-insensitive, in kind, name, preview, input, output and thinking), subcalls included. */
export function searchRecords(t: Trajectory, query: string): Set<string> {
  const q = query.trim().toLowerCase()
  const hits = new Set<string>()
  if (!q) return hits
  for (const r of allRecords(t)) {
    const haystack = [KIND_WORD[r.kind], r.subKind ?? '', r.name ?? '', r.title, textOf(r.input), textOf(r.output), r.thinking ?? ''].join('\n').toLowerCase()
    if (haystack.includes(q)) hits.add(r.id)
  }
  return hits
}

/**
 * Record ids active at any point in [from, to] (Unix seconds, inclusive): a
 * record with its own timing by its span; any other by its turn's span.
 */
export function recordsInInterval(t: Trajectory, from: number, to: number, now: number): Set<string> {
  const hits = new Set<string>()
  const overlaps = (start: number, end: number) => start <= to && end >= from
  const visit = (list: TrajectoryRecord[], turnSpan: [number, number] | null) => {
    for (const r of list) {
      const own: [number, number] | null = r.startedAt !== undefined ? [r.startedAt, r.endedAt ?? now] : null
      const span = own ?? turnSpan
      if (span && overlaps(span[0], span[1])) hits.add(r.id)
      if (r.subcalls) visit(r.subcalls, own ?? turnSpan)
    }
  }
  for (const turn of t.turns) visit(turn.records, [turn.startedAt, turn.endedAt ?? now])
  return hits
}

export interface TimelineSpan {
  id: string
  lane: 'turn' | 'assistant' | 'tool' | 'subagent'
  label: string
  start: number
  /** An assistant step's first token: the span splits waiting from generating. */
  firstToken?: number
  /** Undefined while still running. */
  end?: number
  status: RecordStatus
}

/** A turn's status as a record status (pending until it ends). */
export function turnRecordStatus(status: TurnStatus): RecordStatus {
  if (status === 'failed' || status === 'cancelled') return status
  return TERMINAL.has(status) ? 'completed' : 'pending'
}

/** The spans the overview draws: turns, assistant steps, tool calls and subagent runs, from recorded timing only. */
export function timelineSpans(t: Trajectory): TimelineSpan[] {
  const spans: TimelineSpan[] = []
  for (const turn of t.turns) {
    spans.push({
      id: turn.id,
      lane: 'turn',
      label: `Turn ${turn.index}`,
      start: turn.startedAt,
      ...(turn.endedAt !== undefined ? { end: turn.endedAt } : {}),
      status: turnRecordStatus(turn.status),
    })
    for (const r of turn.records) {
      if (r.startedAt === undefined) continue
      const end = r.endedAt !== undefined ? { end: r.endedAt } : {}
      if (r.subagentId) spans.push({ id: r.id, lane: 'subagent', label: r.title || 'Subagent', start: r.startedAt, ...end, status: r.status })
      else if (r.kind === 'assistant')
        spans.push({ id: r.id, lane: 'assistant', label: `Step ${String(r.step)}`, start: r.startedAt, ...(r.firstTokenAt !== undefined ? { firstToken: r.firstTokenAt } : {}), ...end, status: r.status })
      else if (r.kind === 'tool') spans.push({ id: r.id, lane: 'tool', label: r.name ?? 'Tool', start: r.startedAt, ...end, status: r.status })
    }
  }
  return spans
}
