import { describe, expect, it } from 'vitest'
import type { OAITurn, StoredSessionItem } from '@/api/types'
import {
  allRecords,
  buildTrajectory,
  recordsInInterval,
  searchRecords,
  timelineSpans,
  turnRecordStatus,
  type SubagentRun,
} from '@/ui/trajectory/build-trajectory'
import { STATUS } from '@/ui/trajectory/labels'
import { turnLanes } from '@/ui/trajectory/lanes'
import { storyOf } from '@/ui/trajectory/story'
import delegation from '../fixtures/live/subagent.json'
import live from '../fixtures/live/web-search.json'

const TURNS = live.turns as OAITurn[]
const ITEMS = live.items as StoredSessionItem[]
const D_TURNS = delegation.turns as OAITurn[]
const D_ITEMS = delegation.items as StoredSessionItem[]
const RUNS = delegation.subagents as unknown as SubagentRun[]
const usage = { input_tokens: 1200, input_tokens_details: { cached_tokens: 0 }, output_tokens: 340, output_tokens_details: { reasoning_tokens: 120 }, total_tokens: 1540 }

describe('buildTrajectory on the recorded web-search turn', () => {
  const t = buildTrajectory(TURNS, ITEMS)

  it('groups the turn into User, Assistant steps and Tool calls, in order', () => {
    expect(t.between).toEqual([])
    expect(t.turns.map((x) => [x.id, x.index, x.status])).toEqual([['turn_4', 1, 'completed']])
    expect(t.turns[0].records.map((r) => [r.kind, r.step ?? r.name ?? null])).toEqual([
      ['user', null],
      ['assistant', 1],
      ['tool', 'web_search'],
      ['assistant', 2],
      ['tool', 'web_fetch'],
      ['assistant', 3],
    ])
  })

  it('an Assistant step has its thinking and its own text, without the repeated thinking', () => {
    const steps = t.turns[0].records.filter((r) => r.kind === 'assistant')
    expect(steps[0].thinking).toMatch(/^The user wants a web search/)
    expect(steps[0].output).toBe('')
    expect(steps[0].title).toMatch(/^The user wants a web search/) // a step without text previews its thinking
    expect(steps[2].output).toMatch(/^The latest stable Node\.js release is \*\*v26\.13\.0\*\*/)
    expect(steps[2].title).toMatch(/^The latest stable Node\.js release is v26\.13\.0 /)
    expect(steps[2].chatItemId).toBe('item_msg_32')
    expect(steps[0].chatItemId).toBe('item_reason_18')
  })

  it('a Tool call has its recorded name, argument summary, input, output and step', () => {
    const [search, fetch] = t.turns[0].records.filter((r) => r.kind === 'tool')
    expect(search).toMatchObject({ name: 'web_search', title: 'latest stable Node.js release version, Node.js current LTS version', status: 'completed', stepId: 'item_reason_18' })
    expect(search.input).toEqual({ queries: ['latest stable Node.js release version', 'Node.js current LTS version'] })
    expect(typeof fetch.output).toBe('string')
    expect(fetch.chatItemId).toBe('item_fn_27')
  })

  it('carries the turn timing and usage only when recorded', () => {
    expect(t.turns[0]).toMatchObject({ startedAt: 1794192041, endedAt: 1794192054 })
    expect(t.turns[0].usage).toBeUndefined()
    expect(buildTrajectory([{ ...TURNS[0], usage }], ITEMS).turns[0].usage).toEqual(usage)
    // Items have no timestamps: no record gets made-up timing.
    expect(allRecords(t).every((r) => r.startedAt === undefined && r.endedAt === undefined)).toBe(true)
  })

  it('a call without output is pending while the turn runs, then settles with the turn', () => {
    const callOnly = ITEMS.slice(0, 4)
    const running = buildTrajectory([{ ...TURNS[0], status: 'in_progress', completed_at: null }], callOnly)
    expect(running.turns[0].records.map((r) => r.status)).toEqual(['completed', 'pending', 'pending'])
    expect(running.turns[0].endedAt).toBeUndefined()
    const failed = buildTrajectory([{ ...TURNS[0], status: 'failed' }], callOnly)
    expect(failed.turns[0].records.find((r) => r.kind === 'tool')?.status).toBe('failed')
    const done = buildTrajectory(TURNS, callOnly)
    expect(done.turns[0].records.find((r) => r.kind === 'tool')?.status).toBe('completed')
  })

  it('a cancelled turn shows Cancelled: its call without output and its last step, not Completed', () => {
    const callOnly = ITEMS.slice(0, 4)
    const cancelled = buildTrajectory([{ ...TURNS[0], status: 'cancelled' }], callOnly)
    expect(turnRecordStatus(cancelled.turns[0].status)).toBe('cancelled')
    expect(STATUS[turnRecordStatus('cancelled')].label).toBe('Cancelled')
    expect(cancelled.turns[0].records.map((r) => [r.kind, r.status])).toEqual([
      ['user', 'completed'],
      ['assistant', 'cancelled'],
      ['tool', 'cancelled'],
    ])
    expect(timelineSpans(cancelled)[0].status).toBe('cancelled')
  })

  it('an assistant step\'s output is its message text as saved (the backend no longer repeats the thinking)', () => {
    const step = (reasoning: string, message: string) => {
      const items = [
        { id: 'item_reason_5', type: 'reasoning', summary: [{ type: 'summary_text', text: reasoning }], status: 'completed', turn_id: 'turn_4' },
        { id: 'item_msg_5', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: message }], status: 'completed', turn_id: 'turn_4' },
      ] as StoredSessionItem[]
      return buildTrajectory(TURNS, items).turns[0].records[0].output
    }
    expect(step('Let me check.', 'It is v26.')).toBe('It is v26.')
    expect(step('Ok', 'Okay, the answer is 4.')).toBe('Okay, the answer is 4.')
  })

  it('items of a turn not loaded yet go to Between turns', () => {
    expect(buildTrajectory([], ITEMS.slice(0, 2)).between.map((r) => r.kind)).toEqual(['user', 'assistant'])
  })
})

describe('buildTrajectory on the recorded delegation', () => {
  const t = buildTrajectory(D_TURNS, D_ITEMS, RUNS)
  const call = t.turns[0].records.find((r) => r.name === 'subagent')!

  it('nests the subagent activity as subcalls under the delegating call', () => {
    expect(call.title).toBe('List workspace files and count')
    expect(call.subagentId).toBe(RUNS[0].subagent.id)
    expect(call.subcalls?.length).toBeGreaterThan(0)
    expect(call.subcalls?.every((r) => r.kind === 'subtool' && r.chatItemId === call.chatItemId)).toBe(true)
    expect(call.subcalls?.map((r) => r.subKind)).toContain('tool')
    // Child ids reuse the parent's item ids; records stay unique.
    const ids = allRecords(t).map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('times the delegating call by the subagent run and takes its status', () => {
    const child = RUNS[0].turns[0]
    expect(call).toMatchObject({ startedAt: child.started_at, endedAt: child.completed_at, status: 'completed' })
  })

  it('keeps the two turns apart; the follow-up turn is still running', () => {
    expect(t.turns.map((x) => [x.index, x.status])).toEqual([[1, 'completed'], [2, 'in_progress']])
    const tools = t.turns[1].records.filter((r) => r.kind === 'tool')
    expect(tools.map((r) => r.name)).toEqual(['command', 'glob', 'glob', 'command'])
    expect(t.turns[1].endedAt).toBeUndefined()
  })

  it('carries the subagent prompt and the model it ran (resource first, else the call argument)', () => {
    expect(call.prompt).toMatch(/^Your task: list the files/)
    expect(call.model).toBeUndefined()
    const withModel = RUNS.map((run) => ({ ...run, subagent: { ...run.subagent, model: 'deepseek-flash' } }))
    const traced = buildTrajectory(D_TURNS, D_ITEMS, withModel).turns[0].records.find((r) => r.name === 'subagent')!
    expect(traced.model).toBe('deepseek-flash')
    expect(traced.subcalls!.filter((r) => r.subKind === 'assistant').every((r) => r.model === 'deepseek-flash')).toBe(true)
    const asked = D_ITEMS.map((item) => (item.type === 'function_call' && item.name === 'subagent' ? { ...item, arguments: { ...(item.arguments as object), model: 'deepseek-pro' } } : item)) as StoredSessionItem[]
    expect(buildTrajectory(D_TURNS, asked).turns[0].records.find((r) => r.name === 'subagent')!.model).toBe('deepseek-pro')
  })

  it('without subagent data the call has no subcalls', () => {
    expect(buildTrajectory(D_TURNS, D_ITEMS).turns[0].records.find((r) => r.name === 'subagent')?.subcalls).toBeUndefined()
  })
})

describe('search and the interval filter', () => {
  it('search is case-insensitive and reaches folded subcalls', () => {
    const t = buildTrajectory(D_TURNS, D_ITEMS, RUNS)
    const hits = searchRecords(t, 'LS -LA')
    expect([...hits].some((id) => id.startsWith(`${RUNS[0].subagent.id}/`))).toBe(true)
    expect(searchRecords(t, '   ').size).toBe(0)
    expect([...searchRecords(buildTrajectory(TURNS, ITEMS), 'web_fetch')]).toEqual(['item_fn_27'])
  })

  it('the interval keeps records active in it, by their own timing or their turn', () => {
    const t = buildTrajectory(D_TURNS, D_ITEMS, RUNS)
    const now = 1794193100
    const call = t.turns[0].records.find((r) => r.name === 'subagent')!
    // Past turn 1's end, only the subagent run (and the follow-up turn) is active.
    const late = recordsInInterval(t, call.endedAt! - 1, call.endedAt! - 1, now)
    expect(late.has(call.id)).toBe(true)
    expect(late.has('item_msg_8')).toBe(false)
    expect(recordsInInterval(t, 0, now, now).size).toBe(allRecords(t).length)
  })

  it('the overview spans are turns and subagent runs only', () => {
    const spans = timelineSpans(buildTrajectory(D_TURNS, D_ITEMS, RUNS))
    expect(spans.map((s) => [s.lane, s.label])).toEqual([
      ['turn', 'Turn 1'],
      ['subagent', 'List workspace files and count'],
      ['turn', 'Turn 2'],
    ])
    expect(spans[2].end).toBeUndefined()
  })
})

describe('an agent such as Claude Code that answers instead of the chat\'s own loop', () => {
  const at = (from: number | undefined, to?: number) => ({ timing: { ...(from === undefined ? {} : { started_at_ms: from * 1000 }), ...(to === undefined ? {} : { completed_at_ms: to * 1000 }) } })
  const base = { turn_id: 'turn_r1', subagent_id: 'r1', status: 'completed' }
  const items = [
    { ...base, id: 'r1_user', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Add both numbers' }], ...at(undefined, 100) },
    { ...base, id: 's1', type: 'function_call', name: 'Agent', call_id: 's1', arguments: '{"description":"Read a.txt","prompt":"Read it"}', ...at(102, 110) },
    { ...base, id: 's2', type: 'function_call', name: 'Agent', call_id: 's2', arguments: '{"description":"Read b.txt"}', ...at(103, 104) },
    { ...base, id: 's3', type: 'function_call', name: 'Read', call_id: 's3', arguments: '{"file_path":"/w/a.txt"}', parent_call_id: 's1', ...at(105, 106) },
    { ...base, id: 's4', type: 'function_call', name: 'Read', call_id: 's4', arguments: '{"file_path":"/w/b.txt"}', parent_call_id: 's2', ...at(105, 109) },
    { ...base, id: 's5', type: 'function_call', name: 'mcp__agentry__delegate', call_id: 's5', arguments: '{"to":"Reviewer (Yours)","task":"Check"}', ...at(110, 111) },
    { ...base, id: 's6', type: 'function_call_output', call_id: 's5', output: 'started subagent child-9', ...at(undefined, 111) },
    { ...base, id: 's7', type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Eight' }], ...at(120, 124) },
  ] as unknown as StoredSessionItem[]
  const turn = (id: string, from: number, to: number) => ({ id, status: 'completed', created_at: from, started_at: from, completed_at: to }) as OAITurn
  const run = (over: object): SubagentRun => ({ subagent: { id: 'r1', name: 'Claude Code', status: 'closed', created_at: 100, direct: true, task: 'Add both numbers', ...over } as SubagentRun['subagent'], turns: [turn('turn_r1', 100, 125)], items })
  const child: SubagentRun = { subagent: { id: 'child-9', status: 'closed', created_at: 110 } as SubagentRun['subagent'], turns: [turn('turn_c', 111, 119)], items: [] }

  it('as the brain its run is a turn, with a lane for each helper: its own and Agentry\'s', () => {
    const t = buildTrajectory([], [], [run({ brain: true }), child])
    expect(t.turns.map((x) => [x.id, x.status, x.endedAt])).toEqual([['turn_r1', 'completed', 125]])
    const lanes = turnLanes(t.turns, { leadName: 'Ada' })
    expect(lanes.map((l) => [l.name, l.parentId, l.bars.map((b) => b.label).join()])).toEqual([
      ['Ada', undefined, 'Write'],
      ['Read a.txt', 'lead', 'Read a file'],
      ['Read b.txt', 'lead', 'Read a file'],
      ['Reviewer', 'lead', 'Work'],
    ])
    // Answered at once and worked on: its last step says how long.
    expect(t.turns[0].records.find((r) => r.id === 'r1/s2')?.endedAt).toBe(109)
    expect(storyOf(t.turns[0]).map((l) => l.what)).toEqual(['asked', 'gave work to', 'read', 'read', 'gave work to', 'answered'])
  })

  it('sent with @ it has a lane of its own that nobody gave away', () => {
    const t = buildTrajectory([], [], [run({ brain: false }), child])
    const lanes = turnLanes(t.turns, { leadName: 'Ada' })
    expect(lanes.map((l) => [l.name, l.parentId])).toEqual([['Claude Code', undefined], ['Read a.txt', 'r1'], ['Read b.txt', 'r1'], ['Reviewer', 'r1']])
    expect(storyOf(t.turns[0]).slice(0, 2)).toMatchObject([{ who: 'you', what: 'asked' }, { who: 'you', what: 'gave this to', chip: 'Claude Code' }])
  })

  it('a helper whose call waits for an approval needs the person', () => {
    const open = items.map((i) => (i.id === 's3' ? { ...i, status: 'in_progress', ...at(105) } : i)) as StoredSessionItem[]
    const running = { ...run({ brain: true, status: 'active' }), items: open, turns: [{ ...turn('turn_r1', 100, 125), status: 'in_progress', completed_at: null } as unknown as OAITurn] }
    const lanes = turnLanes(buildTrajectory([], [], [running, child]).turns, { leadName: 'Ada', waiting: new Set(['s3']) })
    expect(lanes.find((l) => l.name === 'Read a.txt')).toMatchObject({ status: 'needs', note: 'a.txt' })
  })

  it('steps whose call was not kept stay with the agent', () => {
    const t = buildTrajectory([], [], [{ ...run({ brain: true }), items: items.filter((i) => i.id !== 's1') }])
    expect(t.turns[0].records.map((r) => r.id)).toContain('r1/s3')
  })
})

describe('a chat while its subagent works', () => {
  const ms = (from: number, to?: number) => ({ timing: { started_at_ms: from * 1000, ...(to === undefined ? {} : { completed_at_ms: to * 1000 }) } })
  const think = (id: string, from: number, to: number) => ({ id, type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '' }], status: 'completed', turn_id: 't1', ...ms(from, to) })
  const items = [
    think('item_msg_1', 1, 3),
    { id: 'c1', type: 'function_call', name: 'delegate', call_id: 'c1', arguments: '{"to":"helper","task":"Pricing"}', status: 'in_progress', turn_id: 't1', ...ms(3, 3) },
    { id: 'o1', type: 'function_call_output', call_id: 'c1', output: '{"started":true,"id":"kid"}', status: 'completed', turn_id: 't1' },
    think('item_msg_2', 3, 4),
    { id: 'c2', type: 'function_call', name: 'wait_agent', call_id: 'c2', arguments: '{}', status: 'in_progress', turn_id: 't1', ...ms(4, 20) },
    { id: 'o2', type: 'function_call_output', call_id: 'c2', output: '{}', status: 'completed', turn_id: 't1' },
    think('item_msg_3', 20, 21),
  ] as unknown as StoredSessionItem[]
  // The API sends a shell command as completed when it starts.
  const command = { id: 'item_cmd_1', type: 'command_execution', command: 'sleep 9', status: 'completed', turn_id: 'k1', subagent_id: 'kid', ...ms(5) } as unknown as StoredSessionItem
  const running = { started_at: 1, created_at: 1, status: 'in_progress' }
  const kid: SubagentRun = { subagent: { id: 'kid', name: 'Helper', status: 'active', created_at: 3 } as SubagentRun['subagent'], turns: [{ id: 'k1', ...running } as unknown as OAITurn], items: [command as never] }
  const lanes = turnLanes(buildTrajectory([{ id: 't1', ...running } as unknown as OAITurn], items, [kid]).turns, { leadName: 'Ada' })

  it('its shell command runs until the result comes', () => {
    expect(lanes[1]).toMatchObject({ name: 'Pricing', bars: [{ start: 5 }] })
    expect(lanes[1].bars[0].end).toBeUndefined()
  })
  it('what was asked comes first, also when the first step started before it was saved', () => {
    const asked = { id: 'u', type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Hi' }], status: 'completed', turn_id: 't1', timing: { completed_at_ms: 1500 } } as unknown as StoredSessionItem
    const [turn] = buildTrajectory([{ id: 't1', ...running } as unknown as OAITurn], [asked, ...items], [kid]).turns
    expect(storyOf(turn).map((l) => l.what).slice(0, 2)).toEqual(['asked', 'gave work to'])
  })
  it('the time the agent waits is in no bar', () => {
    expect(lanes[0].bars.map((b) => [b.start, b.end])).toEqual([[1, 4], [20, 21]])
  })
})
