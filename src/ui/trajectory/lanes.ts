/** A trajectory as lanes: the agent of the chat, and one lane for each subagent it gave work to. Pure. */
import { joinSteps, joinTime, type Lane, type LaneStatus, type LaneStep } from '@/agents/branches'
import { startsHelper } from '@/chat/delegation'
import { isWaiting, toolWords } from '@/chat/tool-words'
import { firstLine, helperName, plain, turnRecordStatus, type RecordStatus, type TrajectoryRecord, type TrajectoryTurn } from './build-trajectory'

export const LEAD = 'lead'

const LANE_STATUS: Record<RecordStatus, LaneStatus> = { pending: 'working', completed: 'done', failed: 'failed', cancelled: 'stopped' }

/** What an assistant step was: writing when it has text, else thinking. */
export function isWriting(record: TrajectoryRecord): boolean {
  return typeof record.output === 'string' && record.output.trim() !== ''
}

/** The agent's own work among records. Handing work over and waiting for it is not work of its own. */
function stepsOf(records: readonly TrajectoryRecord[]): LaneStep[] {
  let waited = false
  return records.flatMap((record): LaneStep[] => {
    const kind = record.subKind ?? record.kind
    if (record.startedAt === undefined || kind === 'user' || record.subagentId !== undefined) return []
    const afterPause = waited
    const base = { id: record.id, ...(afterPause ? { afterPause } : {}), start: record.startedAt, ...(record.endedAt === undefined ? {} : { end: record.endedAt }), failed: record.status === 'failed' }
    // A step that is over but has no end is a moment, not something still running.
    if (record.endedAt === undefined && record.status !== 'pending') base.end = record.startedAt
    if (kind === 'assistant') waited = false
    if (kind === 'assistant') return [isWriting(record) ? { ...base, kind: 'write', label: () => 'Write' } : { ...base, kind: 'think', label: () => 'Think' }]
    const name = record.name ?? 'tool'
    if (isWaiting(name)) waited = true
    if (startsHelper(name) || isWaiting(name)) return []
    waited = false
    const words = toolWords(name, record.input)
    return [{ ...base, kind: words.kind, label: words.bar }]
  })
}

/** A longer command says nothing at a glance; the step itself has all of it. */
const SHORT_CHIP = 36

/** What a waiting step is about, when that is short. */
function shortChip(record: TrajectoryRecord): string | undefined {
  const { chip } = toolWords(record.name ?? 'tool', record.input)
  return chip !== undefined && chip.length <= SHORT_CHIP ? chip : undefined
}

/** What an agent does now, or the first line of what it said at the end. */
function noteOf(records: readonly TrajectoryRecord[], isWorking: boolean, waitsFor = 0): string | undefined {
  const last = records.at(-1)
  if (!isWorking) return last !== undefined && isWriting(last) ? firstLine(plain(last.output as string), 120) : undefined
  const kind = last?.subKind ?? last?.kind
  if (last === undefined || kind !== 'tool' || last.status !== 'pending' || last.endedAt !== undefined) return 'is thinking'
  const name = last.name ?? 'tool'
  if (isWaiting(name) || startsHelper(name)) return waitsFor === 0 ? 'is waiting' : `is waiting for ${waitsFor} ${waitsFor === 1 ? 'subagent' : 'subagents'}`
  const words = toolWords(name, last.input)
  if (words.chip === undefined) return words.doing
  return words.chip.length > SHORT_CHIP ? `${words.doing} ${words.kind === 'command' ? 'a command' : `${words.chip.slice(0, SHORT_CHIP).trimEnd()}…`}` : `${words.doing} ${words.chip}`
}

interface Helper { call: TrajectoryRecord; parentId: string; parent: LaneStep[] }

/** The helpers among records, each before its own helpers. */
function helpersOf(records: readonly TrajectoryRecord[], parentId: string, parent: LaneStep[]): Helper[] {
  return records
    .filter((record) => record.subagentId !== undefined && record.startedAt !== undefined)
    .sort((a, b) => a.startedAt! - b.startedAt!)
    .flatMap((call) => [{ call, parentId, parent }, ...helpersOf(call.subcalls ?? [], call.subagentId!, stepsOf(call.subcalls ?? []))])
}

/**
 * @param turns - one turn for the picture in a chat, all of them for Trajectory.
 * @param options.waiting - subagents and calls that wait for the person's answer, by id.
 * @returns the chat's agent first, unless it did nothing: then the one the person wrote to is.
 */
export function turnLanes(turns: readonly TrajectoryTurn[], options: { leadName: string; waiting?: ReadonlySet<string> }): Lane[] {
  // A new turn starts a new bar.
  const lead = turns.flatMap((turn) => stepsOf(turn.records).map((step, i) => (i === 0 ? { ...step, afterPause: true } : step)))
  const last = turns.at(-1)
  const lanes: Lane[] = [{ id: LEAD, name: options.leadName, status: last === undefined ? 'done' : LANE_STATUS[turnRecordStatus(last.status)], bars: joinSteps(lead) }]
  for (const { call, parentId, parent } of helpersOf(turns.flatMap((turn) => turn.records), LEAD, lead)) {
    // Asked again later, it is the same one.
    if (lanes.some((lane) => lane.id === call.subagentId)) continue
    const steps = stepsOf(call.subcalls ?? [])
    const asks = call.subcalls?.find((record) => record.status === 'pending' && record.callId !== undefined && options.waiting?.has(record.callId) === true)
    const status = asks !== undefined || options.waiting?.has(call.subagentId!) === true ? 'needs' : LANE_STATUS[call.status]
    const joinAt = joinTime(parent, call.endedAt)
    const note = asks === undefined ? noteOf(call.subcalls ?? [], status === 'working') : shortChip(asks)
    lanes.push({
      id: call.subagentId!,
      name: helperName(call),
      status,
      startedAt: call.startedAt!,
      ...(call.endedAt === undefined ? {} : { endedAt: call.endedAt }),
      ...(note === undefined ? {} : { note }),
      // Work the person sent to it did not come from the chat's agent.
      ...(call.isDirect === true ? {} : { parentId, forkAt: call.startedAt!, ...(joinAt === undefined ? {} : { joinAt }) }),
      // Chats from before steps had times: the whole run is known, so that is the bar.
      // One that only gave work away and waits has none.
      bars: steps.length > 0 || helpersOf(call.subcalls ?? [], call.subagentId!, steps).length > 0 ? joinSteps(steps) : [{ id: call.id, ids: [call.id], label: 'Work', kind: 'work', start: call.startedAt!, ...(call.endedAt === undefined ? {} : { end: call.endedAt }), failed: call.status === 'failed' }],
    })
  }
  // The chat has the agent's answer itself, so its line only says what it does now.
  const isWorking = lanes[0].status === 'working'
  const note = isWorking ? noteOf(last?.records ?? [], true, lanes.filter((lane) => lane.parentId === LEAD && lane.status === 'working').length) : undefined
  if (note !== undefined) lanes[0].note = note
  const isIdle = lanes[0].bars.length === 0 && lanes.length > 1 && !lanes.some((lane) => lane.parentId === LEAD)
  return isIdle ? lanes.slice(1) : lanes
}
