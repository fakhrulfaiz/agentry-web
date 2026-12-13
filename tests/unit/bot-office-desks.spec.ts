import { DESK_W } from '@/ui/bots/office/layout'
import { describe, expect, it } from 'vitest'
import { DESK_CELL, DESK_COLUMNS, DESK_GRID_X, DESK_INSET, deskGroups, planDesks, type DeskGroup } from '@/ui/bots/office/desk-plan'

const group = (id: string, n: number): DeskGroup => ({ id, name: id, botIds: Array.from({ length: n }, (_, i) => `${id}${i}`) })
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('deskGroups', () => {
  const departments = [
    { id: 'd2', name: 'Support', position: 2 },
    { id: 'd1', name: 'Research', position: 1 },
    { id: 'd3', name: 'Empty', position: 3 },
  ]

  it('keeps department order, puts the open area last and omits empty departments', () => {
    const groups = deskGroups(
      [
        { id: 'a', departmentId: null },
        { id: 'b', departmentId: 'd2' },
        { id: 'c', departmentId: 'd1' },
      ],
      departments,
    )
    expect(groups.map((g) => [g.id, g.botIds])).toEqual([['d1', ['c']], ['d2', ['b']], ['', ['a']]])
    expect(groups.at(-1)!.name).toBe('Bots')
  })

  it('seats a bot of a deleted department in the open area', () => {
    const groups = deskGroups([{ id: 'a', departmentId: 'gone' }], departments)
    expect(groups).toEqual([{ id: '', name: 'Bots', botIds: ['a'] }])
  })
})

describe('planDesks', () => {
  it('lets a group of 3 and a group of 4 share a row with two rugs that do not overlap', () => {
    const { desks, areas } = planDesks([group('a', 3), group('b', 4)])
    expect(new Set(desks.map((d) => d.deskY)).size).toBe(1)
    expect(areas).toHaveLength(2)
    expect(overlap(areas[0]!, areas[1]!)).toBe(false)
  })

  it('puts the free columns between groups so a row with several groups spans the work area', () => {
    const { desks } = planDesks([group('a', 2), group('b', 2), group('c', 1)])
    const cols = desks.map((d) => Math.round((d.deskX - DESK_INSET - DESK_GRID_X) / DESK_CELL)).sort((x, y) => x - y)
    expect(cols[0]).toBe(0)
    expect(cols.at(-1)).toBe(DESK_COLUMNS - 1)
    expect(new Set(cols).size).toBe(5)
  })

  it('centres a row with one group', () => {
    const { desks } = planDesks([group('a', 3)])
    const cols = desks.map((d) => Math.round((d.deskX - DESK_INSET - DESK_GRID_X) / DESK_CELL))
    expect(cols).toEqual([2, 3, 4])
  })

  it('puts two groups of 5 on two rows', () => {
    const { desks } = planDesks([group('a', 5), group('b', 5)])
    expect(new Set(desks.map((d) => d.deskY)).size).toBe(2)
  })

  it('gives four groups of 5 a row each, every bot seated once', () => {
    const { desks, areas, rows } = planDesks([group('a', 5), group('b', 5), group('c', 5), group('d', 5)])
    expect(new Set(desks.map((d) => d.agentId)).size).toBe(20)
    expect(rows).toBe(4)
    expect(new Set(desks.map((d) => d.deskY)).size).toBe(4)
    expect(areas).toHaveLength(4)
  })

  it('gives every bot a desk, never overlapping, however many there are', () => {
    for (const groups of [[group('a', 10), group('b', 20)], [group('a', 30), group('b', 30)], []]) {
      const { desks } = planDesks(groups)
      expect(desks).toHaveLength(groups.reduce((n, g) => n + g.botIds.length, 0))
      for (const [i, a] of desks.entries()) {
        for (const b of desks.slice(i + 1)) {
          expect(overlap({ x: a.deskX, y: a.deskY - 39, w: DESK_W, h: 40 }, { x: b.deskX, y: b.deskY - 39, w: DESK_W, h: 40 })).toBe(false)
        }
      }
    }
  })

  it('keeps today\'s rows up to three and continues 240 lower', () => {
    const rowsOf = (n: number) => [...new Set(planDesks(Array.from({ length: n }, (_, i) => group(`g${i}`, 7))).desks.map((d) => d.deskY))].sort((a, b) => a - b)
    expect(rowsOf(1)).toEqual([820])
    expect(rowsOf(2)).toEqual([660, 940])
    expect(rowsOf(3)).toEqual([560, 800, 1040])
    expect(rowsOf(5)).toEqual([560, 800, 1040, 1280, 1520])
  })

  it('adds a row before splitting a group of 7 or fewer, and continues a bigger group on the next row', () => {
    const rowsOfGroup = (id: string, plan: ReturnType<typeof planDesks>) => new Set(plan.desks.filter((d) => d.agentId.startsWith(id)).map((d) => d.deskY)).size
    const small = planDesks([group('a', 5), group('b', 5), group('c', 5), group('d', 5), group('e', 5)])
    for (const id of ['a', 'b', 'c', 'd', 'e']) expect(rowsOfGroup(id, small)).toBe(1)
    expect(small.rows).toBe(5)
    const big = planDesks([group('a', 12)])
    expect(rowsOfGroup('a', big)).toBe(2)
  })
})
