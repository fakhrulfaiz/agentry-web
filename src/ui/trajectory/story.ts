/** What happened in a chat as plain sentences, one per record. Written from tool names and arguments, never by a model. Pure. */
import { startsHelper } from '@/chat/delegation'
import { isWaiting, toolWords } from '@/chat/tool-words'
import { firstLine, helperName, type TrajectoryRecord, type TrajectoryTurn } from './build-trajectory'
import { isWriting, LEAD } from './lanes'

export interface StoryLine {
  /** The record a click opens. */
  id: string
  /** Every record it stands for. */
  ids: string[]
  /** `you`, `lead`, or a subagent's id: gives its name and colour. */
  who: string
  what: string
  chip?: string
  /** The kind of step, for the chip's icon (`StepIcon`). */
  icon?: string
  quote?: string
  state: 'done' | 'running' | 'failed'
  /** Unix seconds, when recorded. */
  at?: number
}

/** Thinking shorter than this is left out: it comes before almost every step. */
const LONG_THOUGHT = 5
const QUOTE_MAX = 160
/** Work given to several within this many seconds is one sentence. */
const TOGETHER = 5

const quoteOf = (value: unknown) => firstLine((typeof value === 'string' ? value : '').replace(/^#+\s*/gm, '').replace(/[*_`]+/g, ''), QUOTE_MAX)

/** A step has its end before its turn has: until then its status is open, but it is over. */
function lineOf(record: TrajectoryRecord, who: string, isLast: boolean): StoryLine | null {
  const kind = record.subKind ?? record.kind
  const base = { id: record.id, ids: [record.id], who, state: record.status === 'pending' && record.endedAt === undefined ? 'running' : record.status === 'failed' ? 'failed' : 'done', ...(record.startedAt === undefined ? {} : { at: record.startedAt }) } satisfies Partial<StoryLine>
  const running = base.state === 'running'
  // A subagent's "user" is the agent that gave it the task: that line is there already.
  if (kind === 'user') return who === LEAD ? { ...base, who: 'you', what: 'asked', quote: quoteOf(record.input) } : null
  if (kind === 'assistant') {
    if (isWriting(record)) return { ...base, what: running ? 'is writing' : isLast ? (who === LEAD ? 'answered' : 'finished') : 'said', quote: quoteOf(record.output) }
    if (running) return { ...base, what: 'is thinking' }
    const seconds = record.startedAt !== undefined && record.endedAt !== undefined ? record.endedAt - record.startedAt : 0
    if (record.status === 'failed') return { ...base, what: 'stopped with an error' }
    return seconds >= LONG_THOUGHT ? { ...base, what: `thought for ${Math.round(seconds)} s` } : null
  }
  const name = record.name ?? 'tool'
  // The person's own line says what was asked.
  if (record.isDirect === true) return { ...base, who: 'you', state: 'done', what: 'gave this to', chip: record.title }
  if (isWaiting(name)) return null
  if (startsHelper(name)) return { ...base, state: record.status === 'failed' && record.subagentId === undefined ? 'failed' : 'done', what: record.status === 'failed' && record.subagentId === undefined ? 'could not give work to' : 'gave work to', chip: helperName(record) }
  const words = toolWords(name, record.input)
  if (base.state === 'failed') return { ...base, what: 'could not finish:', chip: `${words.bar(1)}${words.chip === undefined || words.chip === words.bar(1) ? '' : ` · ${words.chip}`}` }
  return { ...base, what: running ? words.doing : words.did, ...(words.chip === undefined ? {} : { chip: words.chip, icon: words.kind }) }
}

/** The last thing written among records: an answer when nothing came after it. */
function lastWriting(records: readonly TrajectoryRecord[]): string | undefined {
  const last = records.findLast((record) => (record.subKind ?? record.kind) !== 'user')
  return last !== undefined && isWriting(last) ? last.id : undefined
}

export function storyOf(turn: TrajectoryTurn): StoryLine[] {
  const rows: { line: StoryLine; order: number; at: number }[] = []
  // A line without a time keeps its place after the one before it.
  let at = turn.startedAt
  const add = (line: StoryLine | null, fallback: number) => {
    // What was asked comes first: the first step can start a moment before the message is saved.
    if (line !== null) rows.push({ line, order: rows.length, at: rows.length === 0 && line.who === 'you' ? -Infinity : (line.at ?? fallback) })
  }
  const told = new Set<string>()
  /** What the helper of `call` did, and its own helpers. */
  const tell = (call: TrajectoryRecord, from: number) => {
    const who = call.subagentId ?? call.id
    if (call.subcalls === undefined || told.has(who)) return
    told.add(who)
    const end = call.endedAt === undefined ? undefined : lastWriting(call.subcalls)
    let childAt = from
    for (const child of call.subcalls) {
      childAt = child.startedAt ?? childAt
      add(lineOf(child, who, child.id === end), childAt)
      tell(child, childAt)
    }
    // A run that failed without a failed step still says so.
    if (call.status === 'failed' && !call.subcalls.some((child) => child.status === 'failed')) add({ id: call.id, ids: [call.id], who, what: 'stopped with an error', state: 'failed', ...(call.endedAt === undefined ? {} : { at: call.endedAt }) }, childAt)
  }
  const answer = turn.endedAt === undefined ? undefined : lastWriting(turn.records)
  let calls: StoryLine | null = null
  for (const record of turn.records) {
    const line = lineOf(record, LEAD, record.id === answer)
    at = record.startedAt ?? at
    const handedOver = line !== null && record.name !== undefined && startsHelper(record.name) && line.state === 'done'
    if (handedOver && calls !== null && at - (calls.at ?? at) <= TOGETHER) {
      calls.ids.push(record.id)
      calls.chip = `${calls.ids.length} subagents`
    } else {
      add(line, at)
      if (line !== null) calls = handedOver ? line : null
    }
    tell(record, at)
  }
  return rows.sort((a, b) => a.at - b.at || a.order - b.order).map((row) => row.line)
}
