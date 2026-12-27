// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Lane } from '@/agents/branches'
import { timeScale } from '@/agents/branches'
import { BranchPicture } from '@/ui/shared/BranchPicture'
import { TeamPicture } from '@/ui/chat/TeamPicture'
import { PreviewPanelProvider } from '@/preview/store'
import { placeItems } from '@/ui/shared/LinkedColumns'
import type { TrajectoryRecord, TrajectoryTurn } from '@/ui/trajectory/build-trajectory'

afterEach(cleanup)

const lane = (n: number, over: Partial<Lane> = {}): Lane => ({ id: `l${n}`, name: `Agent ${n}`, status: 'done', ...(n === 0 ? {} : { parentId: 'l0', forkAt: n }), bars: [{ id: `b${n}`, ids: [`b${n}`], label: 'Search the web', start: n, end: n + 5, failed: false }], ...over })
const show = (lanes: Lane[], onSelect = vi.fn()) => {
  render(<BranchPicture lanes={lanes} scale={timeScale([{ start: 0, end: 20 }])!} now={20} names="above" label="Work" onSelect={onSelect} />)
  return onSelect
}

describe('BranchPicture', () => {
  it('a bar says who, what, how long and that it failed; a click selects it', async () => {
    const onSelect = show([lane(0), lane(1, { bars: [{ id: 'x', ids: ['x'], label: 'Run a command', start: 1, end: 4, failed: true }] })])
    await userEvent.click(screen.getByRole('button', { name: 'Agent 1: Run a command, 3.0 s, failed' }))
    expect(onSelect.mock.calls[0]?.[0]).toMatchObject({ id: 'x' })
  })
  it('is one stop for Tab; arrows go between lanes', async () => {
    const onSelect = show([lane(0), lane(1), lane(2)])
    await userEvent.tab()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(onSelect.mock.calls[0]?.[0]).toMatchObject({ id: 'b2' })
  })
  it('shows six lanes and the rest on request', async () => {
    show(Array.from({ length: 9 }, (_, i) => lane(i)))
    expect(screen.queryByText('Agent 7')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Show 3 more' }))
    expect(screen.getByText('Agent 7')).toBeInTheDocument()
  })
})

describe('TeamPicture', () => {
  const call = (id: string): TrajectoryRecord => ({ id, kind: 'tool', chatItemId: id, turnId: 't', status: 'completed', title: id, name: 'delegate', startedAt: 1, endedAt: 9, subagentId: `sub_${id}`, subcalls: [] })
  const turn = (records: TrajectoryRecord[], endedAt?: number): TrajectoryTurn => ({ id: 't', index: 1, status: endedAt ? 'completed' : 'in_progress', startedAt: 0, ...(endedAt ? { endedAt } : {}), records })
  const draw = (t: TrajectoryTurn) => render(<PreviewPanelProvider sessionId="s"><TeamPicture turn={t} agentName="Lead" waiting={new Set()} /></PreviewPanelProvider>)
  it('is not there for one subagent', () => {
    draw(turn([call('a')], 20))
    expect(screen.queryByTestId('team-picture')).toBeNull()
  })
  it('a finished turn is one row that opens', async () => {
    draw(turn([call('a'), call('b')], 78))
    await userEvent.click(screen.getByRole('button', { name: /2 subagents · 1m 18s/ }))
    expect(screen.getByRole('button', { name: /^b: Work/ })).toBeVisible()
  })
})

describe('placeItems', () => {
  it('centres an item on what it leads to, and knows its whole family', () => {
    const leaf = (id: string) => ({ id, label: id, content: id })
    const { placed, rows } = placeItems([{ ...leaf('a'), children: [{ ...leaf('b'), children: [leaf('c'), leaf('d')] }, leaf('e')] }, leaf('f')])
    expect(rows).toBe(4)
    expect(Object.fromEntries(placed.map((p) => [p.item.id, [p.column, p.row]]))).toEqual({ a: [0, 1], b: [1, 0.5], c: [2, 0], d: [2, 1], e: [1, 2], f: [0, 3] })
    expect(placed.find((p) => p.item.id === 'b')?.family).toEqual(['a', 'b', 'c', 'd'])
  })
})
