// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import type { OAITurn } from '@/api/types'
import type { MessageView } from '@/chat/reducer'
import { groupTurns, isQuiet, whileWriting } from '@/ui/chat/group-turns'
import { writingLabel } from '@/ui/chat/WritingNow'
import { currentStepLabel, groupLabel, runningLabel, TurnGroup } from '@/ui/chat/TurnGroup'

afterEach(cleanup)

const items: MessageView[] = [
  { kind: 'user', id: 'u', text: 'hi' },
  { kind: 'reasoning', id: 'r', text: 'hmm', streaming: false },
  { kind: 'tool', id: 't', callId: 'c', name: 'ls', args: {}, status: 'done' },
  { kind: 'assistant', id: 'a', text: 'Final answer', streaming: false },
]
const turnOf = new Map([['r', 't1'], ['t', 't1'], ['a', 't1']])
const turn = (status: OAITurn['status']): OAITurn => ({ id: 't1', object: 'agent.session.turn', session_id: 's', agent_id: 'a', status, created_at: 0, started_at: 10, completed_at: 135 })

describe('groupTurns', () => {
  it('keeps a subagent that needs the user outside the folded group', () => {
    const views: MessageView[] = [
      { kind: 'user', id: 'u', text: 'go' },
      { kind: 'reasoning', id: 'r', text: 'hmm', streaming: false },
      { kind: 'tool', id: 't', callId: 'c', name: 'ls', args: {}, status: 'done' },
      { kind: 'subagent', id: 's', subagentId: 'sa1', name: 'Echo', status: 'completed', startedAt: 1, endedAt: 2 } as MessageView,
      { kind: 'assistant', id: 'a', text: 'ok', streaming: false },
    ]
    const of = new Map(views.slice(1).map((v) => [v.id, 't1']))
    const out = groupTurns(views, of, [turn('completed')], { waitingSubagents: new Set(['sa1']) })
    expect(out.map((e) => (e.type === 'group' ? 'group' : e.view.id))).toEqual(['u', 'group', 's', 'a'])
  })
  it('leaves out a finished reply without a word, as after a helper\'s report', () => {
    const empty: MessageView[] = [...items, { kind: 'assistant', id: 'none', text: '', streaming: false }]
    expect(groupTurns(empty, new Map([...turnOf, ['none', 't2']]), [turn('completed')]).some((e) => e.type === 'view' && e.view.id === 'none')).toBe(false)
  })
  it('keeps a running turn expanded', () => {
    expect(groupTurns(items, turnOf, [turn('in_progress')]).every((e) => e.type === 'view')).toBe(true)
  })
  it('says what the turn did: commands, files edited, subagents, other tools', () => {
    const views: MessageView[] = [
      { kind: 'user', id: 'u', text: 'go' },
      { kind: 'tool', id: 'c1', callId: 'c1', name: 'command', args: {}, status: 'done' },
      { kind: 'tool', id: 'c2', callId: 'c2', name: 'sandbox_exec', args: {}, status: 'done' },
      { kind: 'tool', id: 'w1', callId: 'w1', name: 'write', args: { path: 'a.md' }, status: 'done' },
      { kind: 'tool', id: 'e1', callId: 'e1', name: 'edit', args: { path: 'b.md' }, status: 'done' },
      { kind: 'assistant', id: 'a', text: 'Done', streaming: false },
    ]
    const of = new Map(views.slice(1).map((v) => [v.id, 't1']))
    const g = groupTurns(views, of, [turn('completed')])[1]
    expect(groupLabel(g as never)).toBe('Ran 2 commands, edited 2 files · 2m 5s')
  })
  it('reads "Thought for" when the turn only reasoned', () => {
    expect(groupLabel({ views: [items[1]!], seconds: 12 })).toBe('Thought for 12s')
  })
  it('folds a step that stands alone, and a failed one with the steps around it', () => {
    const tool = (id: string, status: 'done' | 'failed'): MessageView => ({ kind: 'tool', id, callId: id, name: 'command', args: {}, status })
    const lines = (views: MessageView[]) => groupTurns(views, new Map(views.map((v) => [v.id, 't1'])), [turn('completed')]).map((e) => (e.type === 'group' ? groupLabel({ views: e.views }) : e.view.id))
    expect(lines([tool('a', 'done')])).toEqual(['Ran a command'])
    expect(lines([tool('a', 'done'), tool('b', 'failed'), tool('c', 'done')])).toEqual(['Ran 3 commands, 1 failed'])
  })

  it('keeps a call with a Connect button visible outside the folded steps', () => {
    const connect = { toolkit: 'googlecalendar', url: 'https://connect.composio.dev/link/x', status: 'initiated' as const }
    const withConnect: MessageView[] = [...items.slice(0, 3), { kind: 'tool', id: 'c', callId: 'c', name: 'apps_connect', args: {}, status: 'done', connect }, items[3]!]
    const entries = groupTurns(withConnect, new Map([...turnOf, ['c', 't1']]), [turn('completed')])
    expect(entries.map((e) => (e.type === 'group' ? 'group' : e.view.id))).toEqual(['u', 'group', 'c', 'a'])
  })
  it('keeps what the agent said between its steps, with a group for each stretch', () => {
    const tool = (id: string): MessageView => ({ kind: 'tool', id, callId: id, name: 'command', args: {}, status: 'done' })
    const said = (id: string): MessageView => ({ kind: 'assistant', id, text: id, streaming: false })
    const views: MessageView[] = [items[0]!, tool('c1'), tool('c2'), said('First'), tool('c3'), tool('c4'), said('Then')]
    const of = new Map(views.slice(1).map((v) => [v.id, 't1']))
    const shape = (status: OAITurn['status']) => groupTurns(views, of, [turn(status)], { live: true }).map((e) => (e.type === 'group' ? groupLabel(e) : e.view.id))
    // No time on either: neither is all of the turn's work.
    expect(shape('completed')).toEqual(['u', 'Ran 2 commands', 'First', 'Ran 2 commands', 'Then'])
    const going = groupTurns(views, of, [turn('in_progress')], { live: true })
    expect(going.some((e) => e.type === 'group' && e.running)).toBe(false)
    expect(isQuiet(going)).toBe(true)
  })
  it('folds a finished turn above its final answer', () => {
    const entries = groupTurns(items, turnOf, [turn('completed')])
    expect(entries.map((e) => (e.type === 'group' ? 'group' : e.view.id))).toEqual(['u', 'group', 'a'])
    expect(groupLabel(entries[1] as never)).toBe('Searched files · 2m 5s')
  })
})

it('names the step of an Agent dock agent while its thought is still being told', () => {
  expect(writingLabel({ text: '', doing: { kind: 'thinking', line: '▸ executor › tools' } })).toBe('executor › tools')
  expect(writingLabel({ text: '', doing: { kind: 'thinking', line: 'Hm, tea' } })).toBe('Thinking…')
})

describe('whileWriting', () => {
  const going = groupTurns(items.slice(0, 3), turnOf, [turn('in_progress')], { live: true })

  it('says what the agent does in the line of its running steps, and nowhere else', () => {
    const { entries, hasLine } = whileWriting(going, { text: '' }, 'Thinking…')
    expect(hasLine).toBe(false)
    expect(runningLabel(entries.at(-1) as never, 40)).toBe('Thinking… · 2 steps · 30s')
    expect(whileWriting(going, undefined, '')).toEqual({ entries: going, hasLine: true })
  })

  it('has the steps as over once the agent writes', () => {
    const { entries, hasLine } = whileWriting(going, { text: 'So' }, 'Writing…')
    expect(entries.at(-1)).not.toHaveProperty('running')
    expect(hasLine).toBe(true)
  })

  it('keeps the line of a step that still runs', () => {
    const working = groupTurns([items[0]!, { ...items[2]!, status: 'running' } as MessageView], turnOf, [turn('in_progress')], { live: true })
    expect(whileWriting(working, { text: '' }, 'Thinking…')).toEqual({ entries: working, hasLine: false })
  })
})

describe('TurnGroup', () => {
  it('is collapsed with a summary and expands on click', async () => {
    const group = groupTurns(items, turnOf, [turn('completed')])[1]
    if (group?.type !== 'group') throw new Error('no group')
    let open = false
    const view = () => <TurnGroup group={group} open={open} onOpenChange={(o) => { open = o; rerender(view()) }}><p>inside</p></TurnGroup>
    const { rerender } = render(view())
    expect(screen.getByText('Searched files · 2m 5s')).toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: /Searched files/ })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
  })
})

describe('live running turns', () => {
  const running: MessageView[] = [
    { kind: 'user', id: 'u', text: 'go' },
    { kind: 'reasoning', id: 'r', text: 'plan', streaming: false },
    { kind: 'tool', id: 'c1', callId: 'c1', name: 'command', args: { command: 'ls' }, status: 'done' },
    { kind: 'tool', id: 'c2', callId: 'c2', name: 'command', args: { command: 'pnpm test' }, status: 'running' },
    { kind: 'action', id: 'x', action: { type: 'tool_approval' } as never },
    { kind: 'assistant', id: 'a', text: 'Running the tests now', streaming: true },
  ]
  const of = new Map(running.slice(1).map((v) => [v.id, 't1']))

  it('folds a running turn into one live group; actions and the newest text stay outside', () => {
    const entries = groupTurns(running, of, [turn('in_progress')], { live: true })
    const group = entries.find((e) => e.type === 'group')
    expect(group).toMatchObject({ type: 'group', running: true, steps: 3, startedAt: 10 })
    expect(group && group.type === 'group' && group.current?.id).toBe('c2')
    const outside = entries.filter((e) => e.type === 'view').map((e) => e.type === 'view' && e.view.id)
    expect(outside).toEqual(['u', 'x', 'a'])
  })

  it('leaves a running turn expanded without live mode ("Always show steps")', () => {
    expect(groupTurns(running, of, [turn('in_progress')]).every((e) => e.type === 'view')).toBe(true)
  })

  it('names the step that an agent of Agent dock is on', () => {
    const told = (text: string) => currentStepLabel({ kind: 'reasoning', id: 'r', text, streaming: true })
    expect(told('▸ planner · 4s\n▸ executor › tools')).toBe('executor › tools')
    expect(told('▸ planner · 4s')).toBe('planner')
    expect(told('Let me see')).toBe('Thinking…')
  })

  it('describes the step in progress', () => {
    expect(currentStepLabel({ kind: 'tool', id: 't', callId: 't', name: 'command', args: { command: 'pnpm test' }, status: 'running' })).toBe('Running pnpm test')
    expect(currentStepLabel({ kind: 'reasoning', id: 'r', text: '', streaming: true })).toBe('Thinking…')
    expect(currentStepLabel(undefined)).toBe('Working…')
    expect(runningLabel({ current: undefined, steps: 4, startedAt: 100 }, 112)).toBe('Working… · 4 steps · 12s')
    expect(runningLabel({ current: undefined, steps: 4, views: [{ kind: 'tool', id: 'f', callId: 'f', name: 'command', args: {}, status: 'failed' }] }, 112)).toBe('Working… · 4 steps · 1 failed')
  })

  it('shows a spinner and the live line while running', () => {
    const group = groupTurns(running, of, [turn('in_progress')], { live: true }).find((e) => e.type === 'group')!
    render(<TurnGroup group={group as never} open={false} onOpenChange={() => {}}><p>steps</p></TurnGroup>)
    expect(screen.getByTestId('turn-group')).toHaveAttribute('data-running')
    expect(screen.getByText(/^Running pnpm test · 3 steps/)).toBeInTheDocument()
  })
})
