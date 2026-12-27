import { describe, expect, it } from 'vitest'
import { evenScale, joinSteps, joinTime, markEvery, roomAhead, timeScale, type LaneStep } from '@/agents/branches'
import { toolWords } from '@/chat/tool-words'
import { LEAD, turnLanes } from '@/ui/trajectory/lanes'
import { storyOf } from '@/ui/trajectory/story'
import type { TrajectoryRecord, TrajectoryTurn } from '@/ui/trajectory/build-trajectory'

const step = (id: string, kind: string, start: number, end?: number, failed = false): LaneStep => ({ id, kind, label: (n) => (n === 1 ? kind : `${n} ${kind}`), start, ...(end === undefined ? {} : { end }), failed })
const rec = (over: Partial<TrajectoryRecord>): TrajectoryRecord => ({ id: 'r', kind: 'tool', chatItemId: 'r', turnId: 't', status: 'completed', title: '', ...over })
const sub = (id: string, name: string, input: unknown, startedAt: number, endedAt?: number, status: TrajectoryRecord['status'] = 'completed') => rec({ id, kind: 'subtool', subKind: 'tool', name, input, startedAt, ...(endedAt === undefined ? {} : { endedAt }), status })

const market = rec({
  id: 'c1', name: 'delegate', title: 'Market research', subagentId: 'sub_1', startedAt: 114, endedAt: 146,
  subcalls: [
    rec({ id: 's/u', kind: 'subtool', subKind: 'user', input: 'look', startedAt: 114, endedAt: 114 }),
    sub('s/1', 'web_search', { query: 'Q4 market size' }, 116, 127),
    sub('s/2', 'web_fetch', { url: 'https://a.example/x' }, 127, 130),
    sub('s/3', 'web_fetch', { url: 'https://b.example/y' }, 130, 141),
    rec({ id: 's/4', kind: 'subtool', subKind: 'assistant', output: '**Growth** is 6%.\nMore', startedAt: 141, endedAt: 146 }),
  ],
})
const tickets = rec({ id: 'c2', name: 'delegate', title: 'Customer voice', subagentId: 'sub_2', status: 'pending', startedAt: 115, subcalls: [sub('q/1', 'query_tickets', {}, 117, 124, 'failed'), sub('q/2', 'bash', { command: 'python group.py' }, 124, undefined, 'pending')] })
const turn: TrajectoryTurn = {
  id: 't', index: 1, status: 'completed', startedAt: 100, endedAt: 172,
  records: [
    rec({ id: 'u', kind: 'user', input: 'Write the report', startedAt: 100, endedAt: 100 }),
    rec({ id: 'a1', kind: 'assistant', thinking: 'hm', output: '', startedAt: 102, endedAt: 113.6 }),
    market, tickets,
    rec({ id: 'w', name: 'wait_agent', startedAt: 115, endedAt: 146 }),
    rec({ id: 'a2', kind: 'assistant', output: 'Here it is.', startedAt: 146.3, endedAt: 172 }),
  ],
}

describe('lanes of a turn', () => {
  const [lead, one, two] = turnLanes([turn], { leadName: 'Report lead', waiting: new Set(['sub_2']) })
  it('gives the agent and each subagent a lane, without handing over and waiting as work', () => {
    expect(lead).toMatchObject({ id: LEAD, name: 'Report lead', status: 'done' })
    expect(lead.bars.map((b) => b.label)).toEqual(['Think', 'Write'])
    expect(one).toMatchObject({ name: 'Market research', parentId: LEAD, forkAt: 114, joinAt: 146.3, status: 'done' })
    expect(one.bars.map((b) => [b.label, b.ids.length])).toEqual([['Search the web', 1], ['Read 2 pages', 2], ['Write', 1]])
  })
  it('a run still going has no join; one that waits says so; a failed step stays on its own', () => {
    expect(two.joinAt).toBeUndefined()
    expect(two.status).toBe('needs')
    expect(two.bars.map((b) => [b.label, b.failed, b.end])).toEqual([['query_tickets', true, 124], ['Run a command', false, undefined]])
  })
  it('a subagent whose steps have no times gets one bar for its run', () => {
    const old = { ...market, subcalls: market.subcalls!.map(({ startedAt: _s, endedAt: _e, ...r }) => r) }
    expect(turnLanes([{ ...turn, records: [old] }], { leadName: 'A' })[1].bars).toMatchObject([{ label: 'Work', start: 114, end: 146 }])
  })
})

describe('joining', () => {
  it('two hundred steps of one kind are one bar, and other work splits it', () => {
    const many = Array.from({ length: 200 }, (_, i) => step(`s${i}`, 'read', i, i + 1))
    expect(joinSteps(many)).toMatchObject([{ label: '200 read', start: 0, end: 200 }])
    expect(joinSteps([...many, step('x', 'write', 100.5, 100.6)])).toHaveLength(3)
  })
  it('never joins when the parent did nothing afterwards', () => {
    expect(joinTime([step('a', 'think', 1, 2)], 9)).toBeUndefined()
    expect(joinTime([step('a', 'think', 1, 2), step('b', 'write', 9.4, 12)], 9)).toBe(9.4)
  })
})

describe('the time axis', () => {
  it('squeezes the quiet time between turns and finds the time back', () => {
    const scale = timeScale([{ start: 0, end: 60 }, { start: 86_400, end: 86_460 }])!
    expect(scale.at(60)).toBeGreaterThan(0.48)
    expect(scale.at(86_400) - scale.at(60)).toBeLessThan(0.04)
    expect(scale.timeAt(scale.at(86_430))).toBeCloseTo(86_430, 3)
    expect([scale.at(-5), scale.at(1e9)]).toEqual([0, 1])
  })
  it('has no axis without times, and one for a single moment', () => {
    expect(timeScale([])).toBeNull()
    expect(timeScale([{ start: 5, end: 5 }])!.at(5)).toBe(0)
    expect(evenScale([3, 1, 3, 1000])!.at(3)).toBe(0.5)
  })
  it('leaves room ahead that changes only now and then', () => {
    expect(roomAhead(0, 2)).toBe(10)
    expect(roomAhead(0, 11)).toBe(roomAhead(0, 13))
    expect(roomAhead(0, 5000)).toBeGreaterThan(5000)
    expect(markEvery(74, 4)).toBe(30)
  })
})

describe('the story of a turn', () => {
  const lines = storyOf(turn).map((l) => [l.who, l.what, l.chip ?? l.quote ?? null, l.state])
  it('says who did what, in order of time', () => {
    expect(lines).toEqual([
      ['you', 'asked', 'Write the report', 'done'],
      [LEAD, 'thought for 12 s', null, 'done'],
      [LEAD, 'gave work to', '2 subagents', 'done'],
      ['sub_1', 'searched the web for', 'Q4 market size', 'done'],
      ['sub_2', 'could not finish:', 'query_tickets', 'failed'],
      ['sub_2', 'is running', 'python group.py', 'running'],
      ['sub_1', 'read', 'a.example/x', 'done'],
      ['sub_1', 'read', 'b.example/y', 'done'],
      ['sub_1', 'finished', 'Growth is 6%.', 'done'],
      [LEAD, 'answered', 'Here it is.', 'done'],
    ])
  })
})

describe('words of a tool', () => {
  it.each([
    ['web_search', { queries: ['a', 'b'] }, 'Search the web', 'a, b'],
    ['edit', { file_path: '/w/src/login.ts' }, 'Edit a file', 'login.ts'],
    ['command', { command: ['pnpm', 'test'] }, 'Run a command', 'pnpm test'],
    ['agentry_kanban', { tool: 'add_card' }, 'Kanban: add card', 'Kanban: add card'],
    ['github.create_issue', '{"title": "x', 'github.create_issue', 'github.create_issue'],
  ])('%s', (name, args, bar, chip) => {
    expect(toolWords(name, args)).toMatchObject({ chip })
    expect(toolWords(name, args).bar(1)).toBe(bar)
  })
})
