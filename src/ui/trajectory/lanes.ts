/** A trajectory as lanes: the agent of the chat, and one lane for each subagent it gave work to. Pure. */
import { joinSteps, joinTime, type Lane, type LaneStatus, type LaneStep } from '@/agents/branches'
import { startsHelper } from '@/chat/delegation'
import { isWaiting, toolWords } from '@/chat/tool-words'
import { helperName, turnRecordStatus, type RecordStatus, type TrajectoryRecord, type TrajectoryTurn } from './build-trajectory'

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
 * @param options.waiting - subagents that wait for the person's answer.
 */
export function turnLanes(turns: readonly TrajectoryTurn[], options: { leadName: string; waiting?: ReadonlySet<string> }): Lane[] {
  const lead = turns.flatMap((turn) => stepsOf(turn.records))
  const last = turns.at(-1)
  const lanes: Lane[] = [{ id: LEAD, name: options.leadName, status: last === undefined ? 'done' : LANE_STATUS[turnRecordStatus(last.status)], bars: joinSteps(lead) }]
  for (const { call, parentId, parent } of helpersOf(turns.flatMap((turn) => turn.records), LEAD, lead)) {
    // Asked again later, it is the same one.
    if (lanes.some((lane) => lane.id === call.subagentId)) continue
    const steps = stepsOf(call.subcalls ?? [])
    const status = options.waiting?.has(call.subagentId!) === true ? 'needs' : LANE_STATUS[call.status]
    const joinAt = joinTime(parent, call.endedAt)
    lanes.push({
      id: call.subagentId!,
      name: helperName(call),
      status,
      // Work the person sent to it did not come from the chat's agent.
      ...(call.isDirect === true ? {} : { parentId, forkAt: call.startedAt!, ...(joinAt === undefined ? {} : { joinAt }) }),
      // Chats from before steps had times: the whole run is known, so that is the bar.
      bars: steps.length > 0 ? joinSteps(steps) : [{ id: call.id, ids: [call.id], label: 'Work', start: call.startedAt!, ...(call.endedAt === undefined ? {} : { end: call.endedAt }), failed: call.status === 'failed' }],
    })
  }
  return lanes
}
